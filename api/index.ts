// Vercel runs the whole Express API as one function. vercel.json sends every /api/* request here.
import app from '../server/src/app.js';

export default app;
