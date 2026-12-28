import { DurableObject } from 'cloudflare:workers';
import { backend, IDLE_MS } from './backend.mjs';
import { gateway } from './gateway.mjs';
import { failure } from './http.mjs';

export class Speech extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const container = ctx.container;
    // A new Durable Object can inherit a running container after a deploy.
    if (container.running) {
      ctx.blockConcurrencyWhile(async () => {
        const info = await container.inspect();
        if (info && info.image !== container.images.base) await container.destroy();
        else if (info) await container.setInactivityTimeout(IDLE_MS);
      });
    }
    this.handle = backend(container, (ms) => scheduler.wait(ms));
  }

  fetch(request) {
    return this.handle(request);
  }
}

const route = gateway();

// Only the application Worker's service binding reaches this entry point.
// The caller cannot select a different instance, even across different houses.
export default {
  async fetch(request, env) {
    try {
      return await route(request, env);
    } catch {
      return failure(503);
    }
  },
};
