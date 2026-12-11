import app from './app';
import { env } from './config/env';
import { connectRedis, redis } from './config/redis';
import { prisma } from './config/database';

async function main(): Promise<void> {
  try {
    // 1. Connect to Redis (or fallback to in-memory)
    await connectRedis();

    // 2. Test database connection with retry for cloud DB cold start
    let connected = false;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        console.log(`🔌 Connecting to database (attempt ${attempt}/3)...`);
        await prisma.$connect();
        console.log('✅ Database connected');
        connected = true;
        break;
      } catch (dbErr: any) {
        console.warn(`⚠️ Database connection attempt ${attempt} failed: ${dbErr?.message || dbErr}`);
        if (attempt < 3) {
          console.log('⏳ Supabase compute may be resuming. Retrying in 3 seconds...');
          await new Promise((res) => setTimeout(res, 3000));
        } else {
          throw dbErr;
        }
      }
    }

    // 3. Start HTTP server
    const server = app.listen(env.PORT, () => {
      console.log(`🚀 Pinclouds server running on port ${env.PORT}`);
      console.log(`   Environment : ${env.NODE_ENV}`);
      console.log(`   API URL     : ${env.API_URL}`);
      console.log(`   Frontend URL: ${env.APP_URL}`);
    });

    // ---------------------------------------------------------------------------
    // Graceful shutdown
    // ---------------------------------------------------------------------------
    const shutdown = async (signal: string) => {
      console.log(`\n🔄 Received ${signal}. Shutting down gracefully…`);
      server.close(async () => {
        await prisma.$disconnect();
        redis.disconnect?.();
        console.log('👋 Server stopped');
        process.exit(0);
      });

      // Force exit after 10 s if graceful shutdown hangs
      setTimeout(() => {
        console.error('⚠️  Forced shutdown after timeout');
        process.exit(1);
      }, 10_000);
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  } catch (error) {
    console.error('❌ Failed to start server:', error);
    process.exit(1);
  }
}

main();
