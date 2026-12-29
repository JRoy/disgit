import { expect, test } from 'bun:test';
import worker from '../src/index';
import { truncate } from '../src/util';

const url = 'https://github.com/example/repo/issues/1#issuecomment-2';
const details = '<details><summary>Logs</summary>build output</details>';

async function render(event, payload) {
  const request = new Request('https://example.com/id/token', {
    method: 'POST',
    headers: { 'X-GitHub-Event': event, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      repository: { full_name: 'example/repo' },
      sender: { login: 'example' },
      ...payload,
    }),
  });

  const originalFetch = globalThis.fetch;
  let embed;
  try {
    globalThis.fetch = async (_, { body }) => {
      [embed] = JSON.parse(body).embeds;
      return new Response(null, { status: 204 });
    };
    const response = await worker.fetch(request, { HIDE_DETAILS_BODY: 'true' });
    expect(response.status).toBe(200);
    return embed;
  } finally {
    globalThis.fetch = originalFetch;
  }
}

test('links hidden summaries to the comment containing the details', async () => {
  const embed = await render('issue_comment', {
    action: 'created',
    issue: { number: 1, title: 'Test' },
    comment: { html_url: url, body: 'Before\n' + details + '\nAfter' },
  });

  expect(embed.description).toBe('Before\n**[Logs](' + url + ')**\nAfter');
});

test('links hidden summaries in check output to the check run', async () => {
  const checkUrl = 'https://github.com/example/repo/runs/1';
  const embed = await render('check_run', {
    action: 'completed',
    check_run: {
      name: 'test',
      conclusion: 'success',
      check_suite: { head_branch: 'main' },
      html_url: checkUrl,
      output: { title: details, summary: details },
    },
  });

  expect(embed.fields).toHaveLength(3);
  for (const field of embed.fields.slice(1)) {
    expect(field.value).toBe('**[Logs](' + checkUrl + ')**');
  }
});

test('hides the entire outer body, even with nested details', () => {
  const nested =
    '<details open><summary><b>Outer</b></summary>first\n' +
    details +
    '\nlast</details>';
  expect(truncate(nested + '\n' + details, 1000, true)).toBe(
    '**Outer**\n**Logs**',
  );
});

test('uses a default label when the summary is absent or empty', () => {
  const input =
    '<details>hidden</details> <DETAILS><SUMMARY> </SUMMARY>more</DETAILS>';
  expect(truncate(input, 1000, true)).toBe('**Details** **Details**');
});

test('escapes brackets and parentheses in summary links', () => {
  const release = 'https://github.com/example/repo/releases/tag/v1(beta)';
  const input = details.replace('Logs', '[CI]\nLogs');
  expect(truncate(input, 1000, true, release)).toBe(
    '**[\\[CI\\] Logs](https://github.com/example/repo/releases/tag/v1%28beta%29)**',
  );
});

test('keeps the link intact when truncating a long summary', () => {
  const input = details.replace('Logs', 'x'.repeat(1200));
  const result = truncate(input, 1000, true, url);
  expect(result.length).toBeLessThanOrEqual(1000);
  expect(result.endsWith('](' + url + ')**...')).toBe(true);
});

test('keeps default spoilers and leaves incomplete blocks intact', () => {
  expect(truncate(details, 1000, false, url)).toBe(
    '**Logs**:\n ||build output||',
  );
  expect(truncate('<details>unfinished', 1000, true)).toBe(
    '<details>unfinished',
  );
});
