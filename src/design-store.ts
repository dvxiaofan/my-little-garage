import { DEFAULT_DESIGN, normalizeDesign, sameDesign, type CarDesign } from './customization.ts';
import { MISSION_IDS } from './missions.ts';
import { MAX_SAVED_TRACKS, normalizeTrack, type SavedTrack } from './track-builder.ts';

export const STORAGE_KEY = 'little-garage.workshop.v1';
export const MAX_SAVED_CARS = 12;
type LocalStorage = Pick<Storage, 'getItem' | 'setItem'>;

export interface GarageData {
  version: 1;
  draft: CarDesign;
  cars: SavedCar[];
  badges?: string[];
  tracks?: SavedTrack[];
}

/** getRandomValues also works on a LAN HTTP page, where randomUUID may be unavailable. */
export function carId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
export interface SavedCar { id: string; design: CarDesign }
export interface RemovedCar { car: SavedCar; index: number }

function copyCar(car: SavedCar): SavedCar { return { id: car.id, design: { ...car.design } }; }
function copyTrack(track: SavedTrack): SavedTrack { return { id: track.id, name: track.name, cells: [...track.cells] }; }

export class DesignStore {
  private current: CarDesign = { ...DEFAULT_DESIGN };
  private collection: SavedCar[] = [];
  private earnedBadges: string[] = [];
  private savedTracks: SavedTrack[] = [];
  private storage: LocalStorage | null;
  private durable = false;

  constructor(storage: LocalStorage | null) {
    this.storage = storage;
    if (!storage) return;
    try {
      const raw = storage.getItem(STORAGE_KEY);
      this.durable = true;
      if (!raw) return;
      const data = JSON.parse(raw);
      if (!data || data.version !== 1) return;
      this.applyParsed(data);
    } catch {
      // Bad JSON and browsers that refuse storage must still allow play.
      this.durable = false;
    }
  }

  private applyParsed(data: Partial<GarageData>): void {
    this.current = normalizeDesign(data.draft);
    this.collection = [];
    const seen = new Set<string>();
    if (Array.isArray(data.cars)) {
      for (const item of data.cars) {
        if (!item || typeof item.id !== 'string' || !item.id || seen.has(item.id)) continue;
        seen.add(item.id);
        this.collection.push({ id: item.id, design: normalizeDesign(item.design) });
        if (this.collection.length === MAX_SAVED_CARS) break;
      }
    }
    this.earnedBadges = [];
    if (Array.isArray(data.badges)) {
      for (const b of data.badges) {
        if (typeof b === 'string' && MISSION_IDS.has(b) && !this.earnedBadges.includes(b)) {
          this.earnedBadges.push(b);
        }
      }
    }
    this.savedTracks = [];
    const seenTracks = new Set<string>();
    if (Array.isArray(data.tracks)) {
      for (const rawTrack of data.tracks) {
        const track = normalizeTrack(rawTrack);
        if (!track || seenTracks.has(track.id)) continue;
        seenTracks.add(track.id);
        this.savedTracks.push(track);
        if (this.savedTracks.length === MAX_SAVED_TRACKS) break;
      }
    }
  }

  snapshot(): GarageData {
    const base: GarageData = { version: 1, draft: this.draft, cars: this.cars };
    if (this.earnedBadges.length) base.badges = [...this.earnedBadges];
    if (this.savedTracks.length) base.tracks = this.tracks;
    return base;
  }

  replace(data: GarageData, save = true): void {
    this.applyParsed(data);
    if (save) this.write();
  }

  get draft(): CarDesign { return { ...this.current }; }
  get cars(): SavedCar[] { return this.collection.map(copyCar); }
  get badges(): string[] { return [...this.earnedBadges]; }
  get tracks(): SavedTrack[] { return this.savedTracks.map(copyTrack); }
  get persisted(): boolean { return this.durable; }
  get isSaved(): boolean { return this.collection.some((car) => sameDesign(car.design, this.current)); }

  update(design: CarDesign): void {
    this.current = normalizeDesign(design);
    this.write();
  }

  save(): 'saved' | 'existing' | 'full' {
    if (this.isSaved) { this.write(); return 'existing'; }
    if (this.collection.length >= MAX_SAVED_CARS) return 'full';
    this.collection.unshift({ id: carId(), design: { ...this.current } });
    this.write();
    return 'saved';
  }

  open(id: string): CarDesign | null {
    const car = this.collection.find((item) => item.id === id);
    if (!car) return null;
    this.update(car.design);
    return this.draft;
  }

  remove(id: string): RemovedCar | null {
    const index = this.collection.findIndex((item) => item.id === id);
    if (index === -1) return null;
    const [car] = this.collection.splice(index, 1);
    this.write();
    return { car: copyCar(car), index };
  }

  restore(removed: RemovedCar): boolean {
    if (this.collection.length >= MAX_SAVED_CARS || this.collection.some((item) => item.id === removed.car.id)) return false;
    this.collection.splice(Math.min(removed.index, this.collection.length), 0, copyCar(removed.car));
    this.write();
    return true;
  }

  earnBadge(id: string): boolean {
    if (!MISSION_IDS.has(id) || this.earnedBadges.includes(id)) return false;
    this.earnedBadges.push(id);
    this.write();
    return true;
  }

  saveTrack(track: Omit<SavedTrack, 'id'> & { id?: string }): 'saved' | 'updated' | 'full' {
    const normalized = normalizeTrack({ ...track, id: track.id || carId() });
    if (!normalized) return 'full';
    const existingIdx = this.savedTracks.findIndex((t) => t.id === normalized.id || t.name === normalized.name);
    if (existingIdx !== -1) {
      this.savedTracks[existingIdx] = normalized;
      this.write();
      return 'updated';
    }
    if (this.savedTracks.length >= MAX_SAVED_TRACKS) return 'full';
    this.savedTracks.unshift(normalized);
    this.write();
    return 'saved';
  }

  removeTrack(id: string): boolean {
    const idx = this.savedTracks.findIndex((t) => t.id === id);
    if (idx === -1) return false;
    this.savedTracks.splice(idx, 1);
    this.write();
    return true;
  }

  private write(): void {
    try {
      if (!this.storage) { this.durable = false; return; }
      this.storage.setItem(STORAGE_KEY, JSON.stringify(this.snapshot()));
      this.durable = true;
    } catch {
      this.durable = false;
    }
  }
}

export function browserDesignStore(): DesignStore {
  try { return new DesignStore(window.localStorage); }
  catch { return new DesignStore(null); }
}
