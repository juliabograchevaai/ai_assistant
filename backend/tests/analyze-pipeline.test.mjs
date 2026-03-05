import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

process.env.DEBUG_MODE = 'false';
process.env.PARSER_PIPELINE_V2 = 'true';
process.env.PARSER_PIPELINE_V2_SHADOW = 'false';
process.env.OPENAI_API_KEY = process.env.OPENAI_API_KEY || 'test-key';

const { handleRequest } = await import('../src/server.mjs');

function createJSONResponse(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

function installMockFetch() {
  const original = global.fetch;
  global.fetch = async (url, options = {}) => {
    const target = String(url || '');
    if (!target.includes('api.openai.com')) {
      return createJSONResponse(500, { error: { message: `Unexpected URL: ${target}` } });
    }

    const body = JSON.parse(options.body || '{}');
    const messages = Array.isArray(body.messages) ? body.messages : [];
    const userMessage = String(messages[messages.length - 1]?.content || '');

    if (userMessage.includes('Translate every item to')) {
      const input = JSON.parse(userMessage.split('Input: ')[1] || '{}');
      const texts = Array.isArray(input.texts) ? input.texts : [];
      return createJSONResponse(200, {
        choices: [
          {
            message: {
              content: JSON.stringify({ translations: texts.map((x) => `[RU] ${x}`) })
            }
          }
        ]
      });
    }

    if (userMessage.includes('Classify each line into one of')) {
      return createJSONResponse(200, {
        choices: [
          {
            message: {
              content: JSON.stringify({
                summary: ['[RU] Завтра идем в библиотеку.'],
                actionItems: [{ text: '[RU] Принести ножницы.', dueDateText: 'завтра', source: 'line' }],
                deadlines: [{ text: '[RU] Встреча в 16:00.', dueDateText: '16:00', source: 'line' }]
              })
            }
          }
        ]
      });
    }

    if (userMessage.includes('User prompt:')) {
      return createJSONResponse(200, {
        choices: [
          {
            message: {
              content: JSON.stringify({
                summary: ['[RU] Инфо'],
                actionItems: [{ text: '[RU] Сделать задачу', child: null, source: 's' }],
                deadlines: [],
                bringBuyItems: [],
                clarificationQuestions: []
              })
            }
          }
        ]
      });
    }

    return createJSONResponse(200, {
      choices: [{ message: { content: JSON.stringify({ summary: [], actionItems: [], deadlines: [] }) } }]
    });
  };

  return () => {
    global.fetch = original;
  };
}

async function callJSON(method, pathname, payload) {
  const bodyText = payload ? JSON.stringify(payload) : '';
  const req = Readable.from([Buffer.from(bodyText, 'utf-8')]);
  req.method = method;
  req.url = pathname;
  req.headers = {
    'content-type': 'application/json'
  };

  const result = await new Promise((resolve) => {
    const res = {
      statusCode: 0,
      headers: {},
      writeHead(status, headers) {
        this.statusCode = status;
        this.headers = headers || {};
      },
      end(chunk) {
        const text = Buffer.isBuffer(chunk) ? chunk.toString('utf-8') : String(chunk || '');
        resolve({ status: this.statusCode, text, headers: this.headers });
      }
    };
    void handleRequest(req, res);
  });

  return {
    status: result.status,
    body: result.text ? JSON.parse(result.text) : {}
  };
}

test('analyze: uses Settings language aliases (Русский) and localizes extracted insights', async () => {
  const restoreFetch = installMockFetch();
  const dataDir = await mkdtemp(path.join(tmpdir(), 'fa-test-'));
  process.env.DATA_DIR = dataDir;
  try {
    const response = await callJSON('POST', '/v1/analyze', {
      text: 'Tomorrow bring scissors',
      targetLanguage: 'Русский',
      childNames: []
    });

    assert.equal(response.status, 200);
    const deadlineTexts = (response.body.deadlines || []).map((x) => String(x.text || ''));
    const actionTexts = (response.body.actionItems || []).map((x) => String(x.text || ''));
    const joined = [...deadlineTexts, ...actionTexts].join(' | ');
    assert.match(joined, /\[RU\]/);
  } finally {
    restoreFetch();
    await rm(dataDir, { recursive: true, force: true });
  }
});

test('analyze: classifies timed updates as events (deadlines), not tasks', async () => {
  const restoreFetch = installMockFetch();
  const dataDir = await mkdtemp(path.join(tmpdir(), 'fa-test-'));
  process.env.DATA_DIR = dataDir;
  try {
    const response = await callJSON('POST', '/v1/analyze', {
      text: 'Meeting at 16:00 in class',
      targetLanguage: 'English',
      childNames: []
    });

    assert.equal(response.status, 200);
    assert.ok((response.body.deadlines || []).length >= 1);
  } finally {
    restoreFetch();
    await rm(dataDir, { recursive: true, force: true });
  }
});

test('analyze: deduplicates repeated tasks', async () => {
  const restoreFetch = installMockFetch();
  const dataDir = await mkdtemp(path.join(tmpdir(), 'fa-test-'));
  process.env.DATA_DIR = dataDir;
  try {
    const response = await callJSON('POST', '/v1/analyze', {
      text: 'bring scissors\nbring scissors',
      targetLanguage: 'English',
      childNames: []
    });

    assert.equal(response.status, 200);
    const actionItems = response.body.actionItems || [];
    assert.equal(actionItems.length, 1);
  } finally {
    restoreFetch();
    await rm(dataDir, { recursive: true, force: true });
  }
});

test('analyze: fallback still returns 200 when OpenAI fails', async () => {
  const originalFetch = global.fetch;
  global.fetch = async () => {
    throw new Error('openai unavailable');
  };
  const dataDir = await mkdtemp(path.join(tmpdir(), 'fa-test-'));
  process.env.DATA_DIR = dataDir;

  try {
    const response = await callJSON('POST', '/v1/analyze', {
      text: 'завтра принести ножницы',
      targetLanguage: 'Русский',
      childNames: []
    });

    assert.equal(response.status, 200);
    assert.ok(Array.isArray(response.body.summary));
    assert.ok(Array.isArray(response.body.actionItems));
    assert.ok(Array.isArray(response.body.deadlines));
  } finally {
    global.fetch = originalFetch;
    await rm(dataDir, { recursive: true, force: true });
  }
});
