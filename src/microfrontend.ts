import tokensCss from './tokens.css?inline';
import stylesCss from './style.css?inline';
import { mountApp, type LittleGarageInstance } from './app.ts';

export interface LittleGarageMicrofrontendOptions {
  apiBase?: string;
}

export interface LittleGarageMicrofrontend {
  dispose(): Promise<void>;
}

const hostCss = `
:host {
  display: block;
  position: relative;
  height: min(88svh, 900px);
  min-height: 760px;
  overflow: clip;
  border-radius: 20px;
  color: var(--ink);
  background: var(--page);
  font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
  -webkit-font-smoothing: antialiased;
}

:host(:has(dialog[open])) {
  overflow: hidden;
}

#app {
  height: 100%;
  min-height: inherit;
}
`;

export function mountLittleGarage(
  host: HTMLElement,
  options: LittleGarageMicrofrontendOptions = {},
): LittleGarageMicrofrontend {
  const shadow = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `<style>${tokensCss.replace(':root', ':host')}\n${stylesCss}\n${hostCss}</style><div id="app"></div>`;
  const appHost = shadow.querySelector<HTMLElement>('#app')!;
  const controller = new AbortController();
  let instance: LittleGarageInstance | null = null;
  let restarting: Promise<void> | null = null;

  const start = async (): Promise<void> => {
    if (controller.signal.aborted) return;
    const next = await mountApp(appHost, {
      apiBase: options.apiBase ?? '/api',
      signal: controller.signal,
      onLogout: restart,
      onRestart: restart,
    });
    if (controller.signal.aborted) {
      next.dispose();
      return;
    }
    instance = next;
  };

  const restart = (): Promise<void> => {
    if (controller.signal.aborted) return Promise.resolve();
    restarting ??= (async () => {
      await instance?.dispose();
      instance = null;
      appHost.replaceChildren();
      await start();
    })().finally(() => {
      restarting = null;
    });
    return restarting;
  };

  void start().catch((error) => {
    if (controller.signal.aborted) return;
    console.error('Unable to mount the little garage:', error);
    appHost.innerHTML = '<main class="family-entry"><div class="entry-card"><h1>小车库没有打开</h1><p class="entry-intro">请稍后重新试试。</p></div></main>';
  });

  return {
    async dispose() {
      if (controller.signal.aborted) return;
      await instance?.dispose();
      instance = null;
      controller.abort();
      shadow.replaceChildren();
    },
  };
}
