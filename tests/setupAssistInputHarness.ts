import { readFileSync } from 'node:fs';
import ts from 'typescript';
import * as input from '../supabase/functions/_shared/setup-assist-input.ts';
import * as response from '../supabase/functions/_shared/setup-assist-response.ts';
import { appendOnlyLapsTelemetryToSetupAssistPrompt } from '../supabase/functions/_shared/setup-assist-onlylaps-context.ts';

export const setupAssistAnswer = {
  summary: 'Entry pushes, exit is satisfactory.', recommended_changes: ['Try a 1/32 inch toe-out trial from the supplied 2/32 inch setting.'],
  why_reasoning: ['Use the supplied steering configuration.'], expected_effect: ['Improve entry response.'], notes_cautions: ['Verify the mechanical convention.'],
};

// Actual handler with infrastructure replaced. No keys, network or DB writes.
export function setupAssistHandler(options: { beta?: boolean; linked?: boolean; usage?: 'reserved' | 'complete' | 'limit' | 'conflict'; invalidToken?: boolean } = {}) {
  let handler: (req: Request) => Promise<Response>;
  let providerBody: { model: string; messages: { role: string; content: string }[]; response_format: unknown; temperature: number };
  const events: string[] = [];
  const saved = { suggestion: 'Previously completed response' };
  const modules = {
    '../_shared/setup-assist-input.ts': input,
    '../_shared/setup-assist-response.ts': response,
    '../_shared/usage-authorization.ts': {
      resolveServerMembership: async () => { events.push('membership'); return 'team'; },
      reserveUsage: async () => { events.push('reserve'); return options.usage === 'complete' ? { status: 'complete', response: saved }
        : options.usage && options.usage !== 'reserved' ? { status: options.usage } : { status: 'reserved', reservation: {} }; },
      finishUsage: async () => { events.push('finish'); }, releaseUsage: async () => {},
    },
    'https://esm.sh/@supabase/supabase-js@2': { createClient: () => ({ auth: { getUser: async () => {
      events.push('auth'); return options.invalidToken ? { error: 'invalid' } : { data: { user: { id: 'verified-user' } } };
    } } }) },
    '../_shared/beta-features.ts': { hasBetaFeatureForUser: async () => !!options.beta },
    '../_shared/onlylaps-setup-context-store.ts': { createOnlyLapsSetupContextStore: () => ({}) },
    '../_shared/setup-assist-onlylaps-context.ts': {
      loadSetupAssistOnlyLapsPromptContext: async ({ betaEnabled }: { betaEnabled: boolean }) => {
        events.push('telemetry');
        return { promptContext: betaEnabled && options.linked ? { promptSection: 'measured_facts: fastest_lap_ms=17800' } : null, debug: {} };
      },
      appendOnlyLapsTelemetryToSetupAssistPrompt,
      toBetaSetupAssistTelemetryDebug: () => ({ context_used: !!options.linked }),
    },
  };
  const source = readFileSync(new URL('../supabase/functions/get-suggestions/index.ts', import.meta.url), 'utf8');
  const js = ts.transpileModule(source.replace('import.meta.main', 'true'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function('require', 'exports', 'Deno', 'fetch', 'console', js)(name => {
    if (!modules[name]) throw new Error(`Unmocked dependency: ${name}`);
    return modules[name];
  }, {}, { env: { get: () => 'fixture-only' }, serve: callback => { handler = callback; } }, async (_url, init) => {
    events.push('provider'); providerBody = JSON.parse(init.body);
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(setupAssistAnswer) } }] }));
  }, { log() {}, error() {} });
  return {
    events, saved,
    call: (body: Record<string, unknown>, signedIn = true) => handler(new Request('https://fixture.invalid', { method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(signedIn ? { Authorization: 'Bearer fixture' } : {}) },
      body: JSON.stringify({ onlyfast_session_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', ...body }) })),
    provider: () => providerBody,
    packet: () => readSetupPacket(providerBody.messages[1].content),
  };
}

export function readSetupPacket(prompt: string) {
  const match = prompt.match(/<SETUP_CONTEXT_UNTRUSTED_DATA>\n([\s\S]*?)\n<\/SETUP_CONTEXT_UNTRUSTED_DATA>/);
  if (!match) throw new Error('Missing setup packet');
  return JSON.parse(match[1]);
}
