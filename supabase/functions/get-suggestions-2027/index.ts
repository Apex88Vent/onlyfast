import { handleSetupAssist } from '../get-suggestions/index.ts';

Deno.serve(req => handleSetupAssist(req, true));
