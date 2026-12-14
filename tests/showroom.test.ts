import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_SAVED_CARS } from '../src/design-store.ts';
import { computeShowroomSlots, MAX_SHOWROOM_CARS } from '../src/showroom.ts';
import { buildPostcardMeta } from '../src/postcard.ts';

test('garage capacity is expanded to 12 saved cars', () => {
  assert.equal(MAX_SAVED_CARS, 12);
});

test('computeShowroomSlots produces non-overlapping well-spaced positions for 1..6 vehicles', () => {
  for (let count = 1; count <= MAX_SHOWROOM_CARS; count++) {
    const slots = computeShowroomSlots(count);
    assert.equal(slots.length, count);
    for (let i = 0; i < slots.length; i++) {
      for (let j = i + 1; j < slots.length; j++) {
        const dist = Math.hypot(slots[i].x - slots[j].x, slots[i].z - slots[j].z);
        assert.ok(dist >= 3.2, `slots ${i} and ${j} for count ${count} should be spaced apart (got ${dist})`);
      }
    }
  }
});

test('buildPostcardMeta produces readable date, badge text, and sanitized PNG filename', () => {
  const meta = buildPostcardMeta({
    title: '特警007 / 车队',
    subtitle: '共 4 辆爱车参展',
    author: '云琛',
    badgeCount: 3,
    now: new Date(2026, 11, 15),
  });
  assert.equal(meta.dateText, '2026-12-15');
  assert.match(meta.badgeText, /3 枚/);
  assert.ok(meta.filename.endsWith('.png'));
  assert.ok(!meta.filename.includes('/'));
});
