import { createClient } from 'redis';
import { createAdapter } from '@socket.io/redis-adapter';

/**
 * Attaches the Redis pub/sub adapter to Socket.IO when REDIS_URL is configured.
 * Gracefully falls back to the built-in in-memory adapter for single-instance dev.
 */
export async function setupRedisAdapter(io, redisUrl) {
  if (!redisUrl) {
    return { enabled: false, close: async () => {} };
  }

  const pubClient = createClient({
    url: redisUrl,
    socket: {
      reconnectStrategy: (retries) => {
        if (retries > 5) return new Error('Redis reconnect limit reached');
        return Math.min(retries * 200, 2000);
      },
    },
  });
  const subClient = pubClient.duplicate();

  pubClient.on('error', (err) => console.warn('[redis:pub]', err.message));
  subClient.on('error', (err) => console.warn('[redis:sub]', err.message));

  try {
    await Promise.all([pubClient.connect(), subClient.connect()]);
    io.adapter(createAdapter(pubClient, subClient));
    console.log('[redis] Socket.IO Redis adapter attached.');
    return {
      enabled: true,
      pubClient,
      subClient,
      close: async () => {
        await Promise.allSettled([pubClient.quit(), subClient.quit()]);
      },
    };
  } catch (err) {
    console.warn(`[redis] Unavailable (${err.message}); falling back to in-memory adapter.`);
    await Promise.allSettled([pubClient.disconnect(), subClient.disconnect()]);
    return { enabled: false, close: async () => {} };
  }
}
