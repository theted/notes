import 'dotenv/config';
import { app } from './app.js';
import { initDb } from './orm.js';
import { probeOpenAI } from './ai.js';

const PORT = Number(process.env.PORT || 4000);

const start = async () => {
  // The schema must be ready before any request: queries name original_content
  try {
    await initDb();
  } catch (e) {
    console.error('Failed to init DB:', e);
    process.exit(1);
  }
  app.listen(PORT, async () => {
    // eslint-disable-next-line no-console
    console.log(`API listening on http://localhost:${PORT}`);
    // Optional: probe OpenAI once on startup (non-fatal)
    if (process.env.AI_STARTUP_CHECK && process.env.OPENAI_API_KEY) {
      try {
        const result = await probeOpenAI();
        if (result.ok) {
          console.log(`OpenAI ready. Model: ${result.model}`);
        } else {
          console.warn(`OpenAI probe failed: ${result.error}`);
        }
      } catch (e) {
        console.warn('OpenAI probe crashed:', e instanceof Error ? e.message : String(e));
      }
    }
  });
};

void start();
