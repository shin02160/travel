async page => {
  const browser = page.context().browser(), checks = [];
  const check = (ok, name) => { if (!ok) throw Error(name); checks.push(name); };
  const context = await browser.newContext(), source = await context.newPage();
  await source.goto('http://127.0.0.1:5197/#tab=quicklog');
  const fixture = await source.evaluate(async () => {
    const { unlockLogVault, exportLogBackup } = await import('/__qa/vault-module');
    const { newCapture } = await import('/__qa/model-module');
    const owner = '00000000-0000-4000-8000-000000000099', trip = '00000000-0000-4000-8000-000000000001';
    const password = 'Synthetic Backup Passphrase';
    const vault = await unlockLogVault(owner, password, { enroll: true });
    await vault.saveContext([{ id: trip, title: '최신 여행 정보', fields: { 상태: '여행중', 여행기간: '2026-12-10' }, calendarZone: 'Asia/Seoul' }]);
    const row = newCapture({ type: 'photo', tripId: trip, rawText: '백업 복원 합성 메모' });
    const attachmentId = crypto.randomUUID(), bytes = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6H1sAAAAASUVORK5CYII='), c => c.charCodeAt(0));
    const sha256 = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(v => v.toString(16).padStart(2, '0')).join('');
    row.attachmentIds = [attachmentId];
    const file = { attachmentId, mimeType: 'image/png', originalName: 'synthetic.png', byteSize: bytes.length, sha256, uploadState: 'pending' };
    await vault.save({ ...row, original: row, files: [file], transportState: 'local_pending', reviewState: 'needs_review', revision: 1 }, [{ attachmentId, blob: new Blob([bytes]) }]);
    return { backup: await exportLogBackup(vault), owner, password, captureId: row.captureId, sha256 };
  });
  check(!fixture.backup.includes('백업 복원 합성 메모') && !fixture.backup.includes('최신 여행 정보'), 'backup contains ciphertext only');
  for (const scenario of ['wrong-password', 'tampered-cipher', 'missing-file', 'duplicate-record', 'correct']) {
    const isolated = await browser.newContext(), target = await isolated.newPage();
    await target.goto('http://127.0.0.1:5197/#tab=quicklog');
    const outcome = await target.evaluate(async ({ fixture, scenario }) => {
      const { restoreLogBackup, vaultOwners, unlockLogVault } = await import('/__qa/vault-module');
      const data = JSON.parse(fixture.backup);
      if (scenario === 'tampered-cipher') { const value = data.captures[0].cipher.binary; data.captures[0].cipher.binary = (value[0] === 'A' ? 'B' : 'A') + value.slice(1); }
      if (scenario === 'missing-file') data.blobs = [];
      if (scenario === 'duplicate-record') data.captures.push(data.captures[0]);
      let failed = false, restored;
      try { restored = await restoreLogBackup(JSON.stringify(data), scenario === 'wrong-password' ? 'Synthetic Wrong Password' : fixture.password); } catch { failed = true; }
      const owners = await vaultOwners();
      if (scenario !== 'correct') return { failed, owners };
      const vault = await unlockLogVault(fixture.owner, fixture.password), rows = await vault.list();
      const blob = await vault.blob(rows[0].captureId, rows[0].files[0]);
      const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))].map(v => v.toString(16).padStart(2, '0')).join('');
      let overwriteBlocked = false; try { await restoreLogBackup(fixture.backup, fixture.password); } catch { overwriteBlocked = true; }
      return { failed, restored, owners, context: await vault.context(), captureId: rows[0].captureId, text: rows[0].rawText, hash, overwriteBlocked };
    }, { fixture, scenario });
    if (scenario !== 'correct') check(outcome.failed && !outcome.owners.length, `${scenario}: no partial restore or owner metadata`);
    else {
      check(!outcome.failed && outcome.restored.attachments === 1, 'authenticated restore succeeds');
      check(outcome.context[0].title === '최신 여행 정보', 'latest encrypted trip context survives backup');
      check(outcome.captureId === fixture.captureId && outcome.text === '백업 복원 합성 메모' && outcome.hash === fixture.sha256, 'original ID, memo and photo hash preserved');
      check(outcome.overwriteBlocked, 'existing vault never overwritten');
    }
    await isolated.close();
  }
  const uiContext = await browser.newContext(), ui = await uiContext.newPage();
  const downloading = source.waitForEvent('download');
  await source.evaluate(backup => { const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([backup], { type: 'application/json' })); link.download = 'synthetic-backup.json'; link.click(); }, fixture.backup);
  await (await downloading).saveAs('D:/Shin/Travel/.playwright-cli/synthetic-backup.json');
  await ui.goto('http://127.0.0.1:5197/#tab=quicklog');
  await ui.getByText('암호화 백업 복원', { exact: true }).click();
  await ui.getByLabel('암호화 백업 파일').setInputFiles('D:/Shin/Travel/.playwright-cli/synthetic-backup.json');
  await ui.getByLabel('백업 보관함 암호').fill(fixture.password);
  await ui.getByRole('button', { name: '검증 후 복원' }).click();
  await ui.getByRole('status').filter({ hasText: '검증해 복원했습니다' }).waitFor();
  check(await ui.getByLabel('백업 보관함 암호').inputValue() === '', 'restore UI clears passphrase');
  await ui.getByLabel('기기 보관함 암호', { exact: true }).fill(fixture.password);
  await ui.getByRole('button', { name: '기기 보관함 열기' }).click();
  await ui.getByRole('button', { name: '장소 도착', exact: true }).waitFor();
  check(await ui.getByLabel('기록할 여행').innerText().then(t => t.includes('최신 여행 정보')), 'restored vault opens without owner network login');
  await ui.getByRole('button', { name: 'Travel Inbox', exact: true }).click();
  await ui.locator('.quick-log-list button').filter({ hasText: '백업 복원 합성 메모' }).waitFor();
  check(true, 'restored memo appears in Inbox after unlock');
  await ui.setViewportSize({ width: 390, height: 844 });
  await ui.screenshot({ path: 'D:/Shin/Travel/docs/qa/quick-log/backup-restored-390.png', fullPage: true });
  await uiContext.close(); await context.close();
  return { passed: checks.length, checks, environment: 'native browser IndexedDB + WebCrypto, synthetic backup only' };
}
