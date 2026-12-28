import { createApp } from './app';
import { connectDB } from './config/db';
import { env } from './config/env';
import { reviewAnalysisService } from './modules/analysis/reviewAnalysis.service';

async function main() {
  await connectDB(env.MONGO_URI);

  // Analyses cut short by a restart are still marked pending: queue them again.
  const resumed = await reviewAnalysisService.resumePending();
  if (resumed > 0) console.log(`Resuming ${resumed} pending review analysis(es)`);

  const app = createApp();
  app.listen(env.PORT, () => {
    console.log(`Server running on http://localhost:${env.PORT}`);
    console.log(`Swagger docs at http://localhost:${env.PORT}/api-docs`);
    console.log(`Review analyzer: ${env.ANALYZER}`);
  });
}

main().catch((err) => {
  console.error('Failed to start server', err);
  process.exit(1);
});
