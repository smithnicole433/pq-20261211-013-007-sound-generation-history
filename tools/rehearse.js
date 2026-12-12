import assert from 'node:assert/strict';

const exact = (page, attribute, value) => page.locator('[data-' + attribute + (value ? '="' + value + '"' : '') + ']');

async function flag(page, action) {
  await page.waitForFunction(() => document.getElementById('status').textContent.includes('办理已确认')
    || document.getElementById('status').textContent.includes('已找回原操作回执'));
  return action;
}

async function operation(page, button, name, expected = 201) {
  const received = page.waitForResponse(response => response.url().endsWith('/' + name));
  await button.click();
  const reply = await received;
  assert.equal(reply.status(), expected, await reply.text());
  await flag(page);
  return reply.json();
}

async function rehear(page, scoped = page) {
  await exact(scoped, 'listen').click();
  await exact(scoped, 'measured').waitFor();
  return exact(scoped, 'measured').textContent();
}

async function controls(page, group, patch) {
  const section = exact(page, 'role', group);
  for (const [name, value] of Object.entries(patch)) {
    const item = section.locator('[name="' + name + '"]');
    if (name === 'source') await item.selectOption(value);
    else await item.fill(String(value));
  }
}

async function issueThroughLostReply(page, origin, expectedCount) {
  let prior;
  await page.route('**/api/desk/*/issue', async route => {
    const reply = await route.fetch();
    assert.equal(reply.status(), 201);
    prior = await reply.json();
    await route.abort('failed');
  }, {times: 1});
  await exact(page, 'issue').click();
  const fallback = page.getByRole('button', {name: '核对原操作'});
  await fallback.waitFor();
  const replay = await operation(page, fallback, 'issue', 200);
  assert.deepEqual(replay, {...prior, reused: true});
  const entries = await page.request.get(origin + '/api/desk/arch/past').then(reply => reply.json());
  assert.equal(entries.length, expectedCount);
  await page.unroute('**/api/desk/*/issue');
  return replay.exhibition;
}

export async function rehearsal(page, origin, monitor) {
  await page.goto(origin, {waitUntil: 'load'});
  await exact(page, 'scene', 'arch').waitFor({state: 'visible'});
  const initial = await monitor.metrics();
  monitor.boundary('setup');
  await exact(page, 'scene', 'arch').click();
  await exact(page, 'desk', 'arch').waitFor();
  await controls(page, 'signal', {level: 100, pan: -100});
  await controls(page, 'texture', {source: 'wings/1', level: 100, pan: -100, delay: 0});
  const strong = await operation(page, exact(page, 'save'), 'save');
  assert.equal(strong.signal.safe, false);
  await exact(page, 'audition').click();

  monitor.boundary('waveform');
  await exact(page, 'graph', 'chime').click();
  await page.getByRole('button', {name: /第一击/u}).waitFor();
  await page.waitForFunction(() => {
    const canvas = document.querySelector('canvas');
    if (!canvas) return false;
    return canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data.some(x => x > 0);
  });

  monitor.boundary('unsafe-audio');
  const strongLabel = await rehear(page);
  const loudProof = await operation(page, exact(page, 'confirm'), 'hear');
  assert.equal(loudProof.rehearsal.full, true);
  monitor.boundary('review');
  await exact(page, 'gallery').click();
  await exact(page, 'issue').waitFor();
  assert.equal(await exact(page, 'issue').isDisabled(), true);

  monitor.boundary('revision');
  await controls(page, 'signal', {level: 65, pan: -27});
  await controls(page, 'texture', {source: 'wings/1', level: 48, pan: 39, delay: 115});
  const safe = await operation(page, exact(page, 'save'), 'save');
  assert.equal(safe.signal.safe, true);
  assert.equal(safe.rehearsal, null);
  await exact(page, 'audition').click();

  monitor.boundary('safe-audio');
  const firstLabel = await rehear(page);
  const approved = await operation(page, exact(page, 'confirm'), 'hear');
  monitor.boundary('issue');
  await exact(page, 'gallery').click();
  await page.locator('input[name="exhibit"]').fill('门楼晚场');
  const firstRelease = await issueThroughLostReply(page, origin, 1);

  await controls(page, 'texture', {source: 'wings/2', level: 48, pan: 39, delay: 115});
  monitor.boundary('upgrade');
  const upgraded = await operation(page, exact(page, 'save'), 'save');
  assert.equal(upgraded.rehearsal, null);
  assert.notEqual(upgraded.signal.peaks, safe.signal.peaks);
  assert.equal(await exact(page, 'issue').isDisabled(), true);
  await exact(page, 'audition').click();

  monitor.boundary('new-audio');
  const secondLabel = await rehear(page);
  assert.notEqual(secondLabel, firstLabel);
  await exact(page, 'generation', 'wings/2').waitFor();
  const secondProof = await operation(page, exact(page, 'confirm'), 'hear');
  monitor.boundary('second-issue');
  await exact(page, 'gallery').click();
  await page.locator('input[name="exhibit"]').fill('门楼复播新版');
  const secondRelease = await issueThroughLostReply(page, origin, 2);

  monitor.boundary('archived');
  await exact(page, 'archived', firstRelease.key).click();
  const archive = page.locator('#desk [data-audience]');
  await exact(archive, 'exhibition', firstRelease.key).waitFor();
  await exact(archive, 'generation', 'wings/1').waitFor();
  await exact(archive, 'slip').click();
  await archive.getByText('完整试听', {exact: false}).waitFor();
  const download = page.waitForEvent('download');
  await archive.getByRole('link', {name: '下载回执'}).click();
  const file = await download;
  assert.equal(file.suggestedFilename(), firstRelease.key + '.txt');
  const slip = await file.createReadStream();
  const pieces = [];
  for await (const piece of slip) pieces.push(piece);
  assert.match(Buffer.concat(pieces).toString(), /提示音 · 铜片试音/u);
  assert.match(Buffer.concat(pieces).toString(), /鸽铃声纹 · wings 第 1 代/u);
  const restored = await rehear(page, archive);
  assert.equal(restored, firstLabel);
  const firstEntry = await page.request.get(origin + '/api/exhibitions/' + firstRelease.key).then(reply => reply.json());
  assert.equal(firstEntry.revision, safe.revision);
  assert.equal(firstEntry.rehearsal.fingerprint, approved.rehearsal.fingerprint);
  const archivedWings = firstEntry.plan.tracks.find(track => track.id === 'wings');
  assert.equal(archivedWings.generation, 1);

  monitor.boundary('missing-sample');
  await exact(page, 'audition').click();
  await exact(page, 'gallery').click();
  await page.route('**/api/audio/wings/1.wav', route => route.fulfill({
    status: 404, contentType: 'application/json; charset=utf-8',
    body: JSON.stringify({code: 'missing_sample', message: '鸽铃声纹 第 1 代样本缺失，不能用其他代声音顶替'}),
  }));
  await exact(page, 'archived', firstRelease.key).click();
  const remounted = page.locator('#desk [data-audience]');
  await exact(remounted, 'exhibition', firstRelease.key).waitFor();
  await exact(remounted, 'listen').click();
  await remounted.getByText(/缺失样本/u).waitFor();
  await remounted.getByText(/不会用现行声音顶替/u).waitFor();
  await page.unroute('**/api/audio/wings/1.wav');

  monitor.boundary('second-review');
  await exact(page, 'archived', secondRelease.key).click();
  const secondArchive = page.locator('#desk [data-audience]');
  await exact(secondArchive, 'exhibition', secondRelease.key).waitFor();
  await exact(secondArchive, 'generation', 'wings/2').waitFor();
  const secondRestored = await rehear(page, secondArchive);
  assert.equal(secondRestored, secondLabel);
  const secondEntry = await page.request.get(origin + '/api/exhibitions/' + secondRelease.key).then(reply => reply.json());
  assert.equal(secondEntry.plan.tracks.find(track => track.id === 'wings').generation, 2);

  monitor.boundary('late-version');
  await page.route('**/api/audio/wings/1.wav', async route => {
    await new Promise(resolve => setTimeout(resolve, 1500));
    return route.continue();
  });
  const currentLabel = await rehear(page, secondArchive);
  assert.equal(currentLabel, secondLabel);
  await page.unroute('**/api/audio/wings/1.wav');
  const lateRows = monitor.rows().filter(row => row.phase === 'late-version');
  assert.ok(!lateRows.some(row => row.path.includes('/wings/1.wav')),
    '另一代资源迟到时也不应被请求，本次声源保持第二代');

  return {
    initial, final: await monitor.metrics(),
    original: {strongLabel, firstBreach: strong.signal.firstBreach, firstLabel, secondLabel,
      restored, secondRestored, peaks: firstEntry.rehearsal.peaks, key: firstEntry.key,
      revision: firstEntry.revision, fingerprint: firstEntry.plan.fingerprint,
      firstGeneration: archivedWings.generation, secondGeneration: 2},
    rows: monitor.rows(),
  };
}
