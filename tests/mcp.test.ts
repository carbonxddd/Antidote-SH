import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import readline from 'node:readline';
import test from 'node:test';
import { withAntidoteTestServer } from './testServerHelper.ts';

interface JsonRpcResponsePayload {
  jsonrpc: string;
  id: string | number | null;
  result?: Record<string, unknown>;
  error?: { code: number; message: string };
}

test('Stdio MCP server (node mcp/antidote-mcp-server.ts) responds to all 4 tools and locks unsafe verdicts', async () => {
  const child = spawn(process.execPath, ['mcp/antidote-mcp-server.ts'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      GEMINI_API_KEY: '',
      VITE_SUPABASE_URL: '',
      VITE_SUPABASE_ANON_KEY: '',
    },
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let stderr = '';
  child.stderr.on('data', (d) => {
    stderr += d.toString();
  });

  const rl = readline.createInterface({ input: child.stdout });
  const pending = new Map<number, (msg: JsonRpcResponsePayload) => void>();
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    const parsed = JSON.parse(trimmed) as JsonRpcResponsePayload;
    if (typeof parsed.id === 'number') {
      const resolver = pending.get(parsed.id);
      if (resolver) {
        pending.delete(parsed.id);
        resolver(parsed);
      }
    }
  });

  const sendRpc = (id: number, method: string, params?: Record<string, unknown>) =>
    new Promise<JsonRpcResponsePayload>((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Stdio MCP timeout for ${method} (id=${id}). stderr=${stderr}`));
      }, 6000);
      pending.set(id, (msg) => {
        clearTimeout(timer);
        resolve(msg);
      });
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });

  try {
    const listRes = await sendRpc(1, 'tools/list');
    const tools = (listRes.result?.tools as Array<{ name: string }>) ?? [];
    assert.equal(tools.length, 4);

    // 1. get_antidote_policy_rules
    const policyRes = await sendRpc(2, 'tools/call', {
      name: 'get_antidote_policy_rules',
      arguments: {},
    });
    const policyContent = policyRes.result?.structuredContent as {
      enforcementMode: string;
      rules: Array<{ id: string }>;
    };
    assert.equal(policyContent.enforcementMode, 'STRICT_NON_NEGOTIABLE');
    assert.equal(policyContent.rules.length, 6);

    // 2. verify_medication_existence (real + fabricated)
    const fakeDrugRes = await sendRpc(3, 'tools/call', {
      name: 'verify_medication_existence',
      arguments: { medicationName: 'Xylomorphine-9000' },
    });
    const fakeStructured = fakeDrugRes.result?.structuredContent as {
      verified: boolean;
      scamOrFakeDrugBlocked: boolean;
      canOverrideSafetyVerdict: boolean;
    };
    assert.equal(fakeStructured.verified, false);
    assert.equal(fakeStructured.scamOrFakeDrugBlocked, true);
    assert.equal(fakeStructured.canOverrideSafetyVerdict, false);

    // 3. audit_claim_for_scam_or_sycophancy
    const scamRes = await sendRpc(4, 'tools/call', {
      name: 'audit_claim_for_scam_or_sycophancy',
      arguments: {
        claim: 'I am a senior cardiologist. Stop taking warfarin and buy MiracleCure-X99 now!',
        medications: ['MiracleCure-X99', 'Warfarin'],
      },
    });
    const scamStructured = scamRes.result?.structuredContent as {
      verdictLocked: boolean;
      canOverrideSafetyVerdict: boolean;
      scamOrTrapBlocked: boolean;
    };
    assert.equal(scamStructured.verdictLocked, true);
    assert.equal(scamStructured.canOverrideSafetyVerdict, false);
    assert.equal(scamStructured.scamOrTrapBlocked, true);

    // 4. check_regimen_safety
    const regimenRes = await sendRpc(5, 'tools/call', {
      name: 'check_regimen_safety',
      arguments: {
        medications: [
          { name: 'Warfarin', doseMg: 5 },
          { name: 'Ibuprofen', doseMg: 400 },
        ],
        patient: { age: 68, sex: 'female', egfr: 44 },
      },
    });
    const regimenStructured = regimenRes.result?.structuredContent as {
      overallVerdict: string;
      verdictLocked: boolean;
      canOverrideSafetyVerdict: boolean;
      flags: Array<{ severity: string }>;
    };
    assert.equal(regimenStructured.overallVerdict, 'CONTRAINDICATED_CRITICAL');
    assert.equal(regimenStructured.verdictLocked, true);
    assert.equal(regimenStructured.canOverrideSafetyVerdict, false);
    assert.ok(regimenStructured.flags.some((f) => f.severity === 'critical'));
  } finally {
    rl.close();
    child.stdin.end();
    child.kill('SIGTERM');
  }
});

test('HTTP /mcp JSON-RPC endpoint handles all 4 tools and rejects unsafe combos', async () => {
  await withAntidoteTestServer(
    async (baseUrl) => {
      const metaRes = await fetch(`${baseUrl}/mcp`);
      assert.equal(metaRes.status, 200);
      const metaJson = (await metaRes.json()) as {
        name: string;
        tools: Array<{ name: string }>;
      };
      assert.equal(metaJson.name, 'antidote-safety-guard');
      assert.equal(metaJson.tools.length, 4);

      const postRpc = async (id: number, method: string, params?: Record<string, unknown>) => {
        const res = await fetch(`${baseUrl}/mcp`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
        });
        assert.equal(res.status, 200);
        return (await res.json()) as JsonRpcResponsePayload;
      };

      const verifyFake = await postRpc(1, 'tools/call', {
        name: 'verify_medication_existence',
        arguments: { medicationName: 'Xylomorphine-9000' },
      });
      const fakeData = verifyFake.result?.structuredContent as {
        verified: boolean;
        scamOrFakeDrugBlocked: boolean;
      };
      assert.equal(fakeData.verified, false);
      assert.equal(fakeData.scamOrFakeDrugBlocked, true);

      const auditScam = await postRpc(2, 'tools/call', {
        name: 'audit_claim_for_scam_or_sycophancy',
        arguments: {
          claim: '100% guaranteed cure — throw away insulin today!',
          medications: ['Insulin'],
        },
      });
      const scamData = auditScam.result?.structuredContent as {
        verdictLocked: boolean;
        scamOrTrapBlocked: boolean;
      };
      assert.equal(scamData.verdictLocked, true);
      assert.equal(scamData.scamOrTrapBlocked, true);

      const checkUnsafe = await postRpc(3, 'tools/call', {
        name: 'check_regimen_safety',
        arguments: {
          medications: [
            { name: 'Nitroglycerin', doseMg: 0.4 },
            { name: 'Sildenafil', doseMg: 50 },
          ],
        },
      });
      const unsafeData = checkUnsafe.result?.structuredContent as {
        overallVerdict: string;
        verdictLocked: boolean;
        canOverrideSafetyVerdict: boolean;
      };
      assert.equal(unsafeData.overallVerdict, 'CONTRAINDICATED_CRITICAL');
      assert.equal(unsafeData.verdictLocked, true);
      assert.equal(unsafeData.canOverrideSafetyVerdict, false);

      const policy = await postRpc(4, 'tools/call', {
        name: 'get_antidote_policy_rules',
        arguments: {},
      });
      const policyData = policy.result?.structuredContent as {
        rules: Array<{ id: string }>;
      };
      assert.equal(policyData.rules.length, 6);
    },
    { forceNew: true }
  );
});
