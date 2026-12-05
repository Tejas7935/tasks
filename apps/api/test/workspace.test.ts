import 'reflect-metadata';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { NestFactory } from '@nestjs/core';
import ExcelJS from 'exceljs';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { configure } from '../src/app.config';
import { AppModule } from '../src/app.module';
import { Database } from '../src/db/database';
import { nextDate, reminderAt, startOfWeek } from '../src/utils/dates';
import { AccountService } from '../src/services/account.service';
import { Storage } from '../src/services/storage.service';
import { csvCell } from '../src/services/spreadsheets.service';
import { Scheduler } from '../src/jobs/scheduler';

test('monthly recurrence keeps its original day after a short month', () => {
  assert.equal(nextDate('2027-01-31', 'MONTHLY', 31), '2027-02-28');
  assert.equal(nextDate('2027-02-28', 'MONTHLY', 31), '2027-03-31');
});

test('startOfWeek returns Monday for any day of week', () => {
  assert.equal(startOfWeek('2026-12-02'), '2026-11-30');
  assert.equal(startOfWeek('2026-11-30'), '2026-11-30');
  assert.equal(startOfWeek('2026-12-06'), '2026-11-30');
});

test('reminders keep local time across daylight saving changes', () => {
  assert.equal(reminderAt('2026-03-07T09:30', 'America/New_York').toISOString(), '2026-03-07T14:30:00.000Z');
  assert.equal(reminderAt('2026-03-08T09:30', 'America/New_York').toISOString(), '2026-03-08T13:30:00.000Z');
});

test('CSV output keeps formula-like task names as text', () => {
  assert.equal(csvCell('=1+1'), '"\'=1+1"');
  assert.equal(csvCell('Some "quoted" words'), '"Some ""quoted"" words"');
});

const connection = process.env.TEST_DATABASE_URL;
test('workspace API persists and protects the connected workflows', { skip: !connection, timeout: 90000 }, async t => {
  if (!connection) return;
  try { process.loadEnvFile('.env'); } catch { /* CI supplies environment directly. */ }
  const schema = 'test_' + randomBytes(8).toString('hex');
  const database = new URL(connection);
  database.searchParams.set('schema', schema);
  Object.assign(process.env, { DATABASE_URL: database.href, DISABLE_SCHEDULER: 'true' });
  execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'deploy'], { cwd: resolve(__dirname, '..'), stdio: 'pipe' });
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ['error'], bodyParser: false });
  app.useBodyParser('json', { limit: '4mb' });
  configure(app);
  await app.listen(0, '127.0.0.1');
  const base = await app.getUrl() + '/api/v1';
  const db = app.get(Database);
  t.after(async () => {
    const storage = app.get(Storage);
    if (process.env.TEST_STORAGE === 'true') {
      const files = await db.attachment.findMany({ select: { objectKey: true } });
      await Promise.allSettled(files.flatMap(({ objectKey }) => [storage.remove(objectKey), storage.remove('pending/' + objectKey)]));
    }
    try { await db.$executeRawUnsafe('DROP SCHEMA "' + schema + '" CASCADE'); }
    finally { await app.close(); await db.$disconnect(); }
  });
  type Session = { cookie?: string };
  const account: Session = {};
  const guest: Session = {};
  async function call<T = any>(session: Session, path: string, method = 'GET', body?: unknown, status = method === 'POST' ? 201 : 200) {
    const form = body instanceof FormData;
    const response = await fetch(base + path, {
      method, redirect: 'manual', headers: {
        ...(session.cookie ? { cookie: session.cookie } : {}),
        ...(body !== undefined && !form ? { 'content-type': 'application/json' } : {}),
      },
      body: body === undefined ? undefined : form ? body : JSON.stringify(body),
    });
    const cookie = response.headers.get('set-cookie');
    if (cookie) session.cookie = cookie.split(';')[0]!;
    const type = response.headers.get('content-type') ?? '';
    const data = type.includes('application/json') ? await response.json() : await response.text();
    assert.equal(response.status, status, method + ' ' + path + ': ' + JSON.stringify(data));
    return { data: data as T, response };
  }
  await call({}, '/health');
  await call({}, '/workspace', 'GET', undefined, 401);
  await call({}, '/auth/setup', 'GET', undefined, 404);
  await call({}, '/auth/setup', 'POST', {}, 404);
  await call({}, '/auth/session', 'GET', undefined, 401);
  await call({}, '/auth/workspace', 'POST', { name: 'Unexpected workspace' }, 401);
  assert.deepEqual((await call({}, '/auth/status')).data, { hasWorkspace: false, workspaceName: null, hasOwner: false });
  const credentials = { email: 'owner@example.test', password: 'super-long-test-password' };
  const accounts = app.get(AccountService);
  const provisioned = await accounts.provisionOwner({ name: 'Owner', ...credentials });
  assert.equal(provisioned.workspaceId, null);
  await assert.rejects(accounts.provisionOwner({ name: 'Another owner', ...credentials, email: 'another@example.test' }), /owner account is already configured/);
  const owner = (await call(account, '/auth/login', 'POST', credentials)).data;
  assert.equal((await call(account, '/auth/session')).data.workspaceId, null);
  await call(account, '/workspace', 'GET', undefined, 403);
  const created = (await call(account, '/auth/workspace', 'POST', { name: 'Workspace', timezone: 'UTC' })).data;
  assert.equal((await call(account, '/auth/session')).data.workspaceId, created.id);
  await call(account, '/auth/workspace', 'POST', { name: 'Another workspace' }, 409);
  const workspace = (await call(account, '/workspace')).data;
  const todo = workspace.statuses.find((s: { name: string }) => s.name === 'To Do')!;
  const done = workspace.statuses.find((s: { isComplete: boolean }) => s.isComplete)!;
  assert.deepEqual(
    workspace.statuses.map((s: { name: string }) => s.name),
    ['Backlog', 'To Do', 'In Dev', 'Dev Done', 'Ready for QA', 'UAT', 'Completed'],
  );
  const a = (await call(account, '/projects', 'POST', { name: 'Website', key: 'WEB' })).data;
  const b = (await call(account, '/projects', 'POST', { name: 'This Week', key: 'TWK' })).data;
  const review = (await call(account, '/workflow/statuses', 'POST', {
    name: 'Review', color: '#113355', isComplete: false, allowedTypes: ['EPIC', 'STORY', 'TASK', 'BUG', 'SUBTASK'],
  })).data;
  await call(account, '/workflow/order', 'PUT', { ids: [...workspace.statuses.map((status: { id: string }) => status.id), review.id].reverse() });

  // Jira Epic + Story + Subtask hierarchy & per-issue-type workflow validation
  const readyForQa = workspace.statuses.find((s: { name: string }) => s.name === 'Ready for QA')!;
  const epic = (await call(account, '/tasks', 'POST', {
    title: 'Q1 Launch Epic', projectId: a.id, issueType: 'EPIC',
  })).data;
  assert.equal(epic.issueKey, 'WEB-1');
  await call(account, '/tasks/' + epic.id, 'PATCH', { version: epic.version, statusId: readyForQa.id }, 400);

  const task = (await call(account, '/tasks', 'POST', {
    title: 'Launch Website', projectId: a.id, issueType: 'STORY', epicId: epic.id, priority: 'HIGH', description: '**Details**', tags: ['website'],
  })).data;
  assert.equal(task.issueKey, 'WEB-2');
  const subtask = (await call(account, '/tasks', 'POST', {
    title: 'Check DNS', parentId: task.id, issueType: 'SUBTASK',
  })).data;
  assert.equal(subtask.issueKey, 'WEB-3');
  assert.equal(subtask.projectId, a.id);

  const epicDetail = (await call(account, '/tasks/' + epic.id)).data;
  assert.equal(epicDetail.epicChildren.length, 1);
  assert.equal(epicDetail.epicChildren[0].id, task.id);

  // Lookup by Jira issueKey (case-insensitive)
  const byKey = (await call(account, '/tasks/web-1')).data;
  assert.equal(byKey.id, epic.id);
  assert.equal(byKey.issueKey, 'WEB-1');

  // Multiple project linkage
  const crossLinked = (await call(account, '/tasks', 'POST', {
    title: 'Cross-project Integration', projectId: a.id, linkedProjectIds: [b.id],
  })).data;
  assert.equal(crossLinked.linkedProjects.length, 1);
  assert.equal(crossLinked.linkedProjects[0].project.id, b.id);
  assert.ok((await call(account, '/tasks?projectId=' + b.id)).data.items.some((item: { id: string }) => item.id === crossLinked.id));
  const unlinkedProject = (await call(account, '/tasks/' + crossLinked.issueKey, 'PATCH', {
    version: crossLinked.version, linkedProjectIds: [],
  })).data;
  assert.equal(unlinkedProject.linkedProjects.length, 0);
  assert.ok(!(await call(account, '/tasks?projectId=' + b.id)).data.items.some((item: { id: string }) => item.id === crossLinked.id));
  await call(account, '/tasks/' + crossLinked.id + '/archive', 'PUT', { archived: true });

  const path = '/tasks/' + task.id;
  // Move issue to project b (also cascades project + issueKeys cleanly)
  const movedToB = (await call(account, path, 'PATCH', { version: task.version, projectId: b.id })).data;
  assert.equal(movedToB.projectId, b.id);
  assert.equal(movedToB.issueKey, 'TWK-1');
  const moved = (await call(account, path, 'PATCH', { version: movedToB.version, statusId: review.id })).data;
  assert.equal(moved.priority, 'HIGH');
  assert.equal(moved.description, '**Details**');
  assert.deepEqual(moved.tags, ['website']);
  await call(account, path, 'PATCH', { version: movedToB.version, title: 'Stale edit' }, 409);
  const inSecondList = (await call(account, '/tasks?projectId=' + b.id)).data;
  assert.ok(inSecondList.items.some((item: { id: string; status: { name: string } }) => item.id === task.id && item.status.name === 'Review'));
  assert.equal((await call(account, '/workflow/statuses/' + review.id + '/impact')).data.affected, 1);
  await call(account, '/workflow/statuses/' + review.id, 'PATCH', { replacementId: done.id }, 409);
  await call(account, '/workflow/statuses/' + review.id, 'PATCH', { replacementId: done.id, confirm: true });
  assert.ok((await call(account, path)).data.completedAt);
  assert.ok((await call(account, path + '/activity')).data.items.some((row: { type: string }) => row.type === 'workflow.updated'));
  assert.equal((await call(account, '/dashboard')).data.completed, 1);

  const { path: invite } = (await call(account, '/invitations', 'POST', { email: 'teammate@example.test' })).data;
  const token = new URL(invite, base).searchParams.get('invite')!;
  const inviteInfo = (await call({}, '/auth/invitation?token=' + token)).data;
  assert.equal(inviteInfo.email, 'teammate@example.test');
  assert.equal(inviteInfo.workspaceName, 'Workspace');
  const member = (await call(guest, '/auth/accept', 'POST', { token, name: 'Teammate', password: 'super-long-test-password' })).data;
  await call(guest, '/auth/workspace', 'POST', { name: 'Another workspace' }, 403);
  await call(guest, '/workflow/statuses', 'POST', {}, 403);
  await call(guest, path, 'GET', undefined, 404);
  await call(account, `/projects/${b.id}/access/${member.id}`, 'PUT', { role: 'VIEWER' });
  assert.equal((await call(guest, path)).data.canEdit, false);
  await call(guest, path, 'PATCH', { version: moved.version, title: 'Forbidden' }, 404);
  const currentForReporter = (await call(account, path)).data;
  const reassignedReporter = (await call(account, path, 'PATCH', { version: currentForReporter.version, creatorId: member.id })).data;
  assert.equal(reassignedReporter.creator.id, member.id);
  const restoredReporter = (await call(account, path, 'PATCH', { version: reassignedReporter.version, creatorId: owner.id })).data;
  assert.equal(restoredReporter.creator.id, owner.id);
  const comment = (await call(guest, path + '/comments', 'POST', { body: '**Launch review**', mentions: [owner.id] })).data;
  await call(guest, path + '/comments/' + comment.id, 'PATCH', { body: '**Launch note**', mentions: [owner.id] });
  assert.equal(await db.commentRevision.count({ where: { commentId: comment.id } }), 1);
  assert.ok((await call(account, '/notifications')).data.items.some((entry: { kind: string }) => entry.kind === 'mention'));
  assert.equal((await call(guest, '/tasks?q=Launch%20note')).data.total, 1);
  assert.equal((await call(account, '/exports?q=Launch%20note')).response.status, 200);

  if (process.env.TEST_STORAGE === 'true') {
    for (const [session, name, commentId] of [[account, 'launch-file.txt', undefined], [guest, 'review-note.txt', comment.id]] as const) {
      const bytes = 'Private test file';
      const file = (await call(session, path + '/files', 'POST', { fileName: name, mimeType: 'text/plain', size: bytes.length, commentId })).data;
      await call(session, path + '/files/' + file.id + '/finalize', 'POST', undefined, 409);
      const put = await fetch(file.url, { method: 'PUT', headers: { 'content-type': 'text/plain' }, body: bytes });
      assert.ok(put.ok, await put.text());
      await call(session, path + '/files/' + file.id + '/finalize', 'POST');
      await call(session, path + '/files/' + file.id + '/finalize', 'POST');
      const download = await call(guest, path + '/files/' + file.id + '/download', 'GET', undefined, 302);
      assert.equal(await (await fetch(download.response.headers.get('location')!)).text(), bytes);
      await call({}, path + '/files/' + file.id + '/download', 'GET', undefined, 401);
      await call(session, path + '/files/' + file.id, 'DELETE');
      await call(guest, path + '/files/' + file.id + '/download', 'GET', undefined, 404);
    }
  }
  await call(guest, path + '/comments/' + comment.id, 'DELETE');
  assert.equal((await call(guest, '/tasks?q=Launch%20note')).data.total, 0);
  await call(account, '/projects/' + b.id, 'PATCH', { archived: true });
  await call(guest, path, 'GET', undefined, 404);
  assert.equal((await call(account, '/tasks?projectId=' + a.id)).data.total, 1);
  await call(account, '/projects/' + b.id, 'PATCH', { archived: false });
  await call(guest, path);

  const blocker = (await call(account, '/tasks', 'POST', { title: 'Blocker', projectId: b.id, issueType: 'BUG' })).data;
  await call(account, '/projects/' + b.id + '/task-order', 'PUT', { taskId: blocker.id, anchorId: task.id, direction: 'before' });
  assert.deepEqual(
    (await call(account, '/tasks?projectId=' + b.id + '&sort=manual')).data.items.map((item: { id: string }) => item.id),
    [blocker.id, task.id, subtask.id],
  );
  await call(account, '/tasks/' + blocker.id + '/archive', 'PUT', { archived: true });
  assert.equal((await call(account, '/tasks?scope=archive')).data.items[0].id, blocker.id);
  await call(account, '/tasks/' + blocker.id + '/archive', 'PUT', { archived: false });
  await call(account, path + '/dependencies/' + blocker.id, 'PUT');
  assert.equal((await call(account, '/tasks/' + blocker.id)).data.blocks[0].blocked.id, task.id);
  await call(account, '/tasks/' + blocker.id + '/dependencies/' + task.id, 'PUT', undefined, 400);
  await call(account, '/tasks/bulk', 'POST', { ids: [task.id, blocker.id], statusId: todo.id });
  assert.equal((await call(account, path)).data.completedAt, null);
  assert.equal((await call(account, '/dashboard')).data.trend.reduce((total: number, item: { count: number }) => total + item.count, 0), 1);
  const reminderTime = new Date(Date.now() + 600000).toISOString().slice(0, 16);
  await call(account, path + '/reminders', 'POST', { at: reminderTime, frequency: null });
  const occurrence = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  await call(account, path + '/recurrence', 'PUT', { frequency: 'WEEKLY', nextOn: occurrence });
  const future = new Date(Date.now() + 2 * 86400000);
  await app.get(Scheduler).run(future);
  await app.get(Scheduler).run(future);
  assert.equal(await db.notification.count({ where: { taskId: task.id, kind: 'reminder' } }), 1);
  assert.equal(await db.activity.count({ where: { taskId: task.id, type: 'recurrence.generated' } }), 1);
  await call(account, path + '/recurrence', 'DELETE');

  const csv = new FormData();
  csv.set('file', new Blob(['title,priority,issueType\nImported task,LOW,BUG']), 'tasks.csv');
  const preview = (await call(account, '/imports/preview', 'POST', csv)).data;
  assert.equal((await call(account, '/imports/execute', 'POST', { ...preview, validateOnly: true })).data.valid, 1);
  assert.equal((await call(account, '/imports/execute', 'POST', preview)).data.created, 1);
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('Tasks');
  sheet.addRow(['title', 'dueDate']);
  sheet.addRow(['Excel task', new Date('2027-04-20T00:00:00Z')]);
  const workbook = new FormData();
  workbook.set('file', new Blob([Buffer.from(await book.xlsx.writeBuffer())]), 'tasks.xlsx');
  const workbookPreview = (await call(account, '/imports/preview', 'POST', workbook)).data;
  assert.equal(workbookPreview.rows[0][1], '2027-04-20');
  assert.equal((await call(account, '/imports/execute', 'POST', workbookPreview)).data.created, 1);
  const excel = await fetch(base + '/exports?format=xlsx&q=Excel%20task', { headers: { cookie: account.cookie! } });
  assert.equal(excel.status, 200);
  const exported = new ExcelJS.Workbook();
  await exported.xlsx.load(Buffer.from(await excel.arrayBuffer()) as never);
  assert.equal(exported.worksheets[0]?.getCell('A2').value, 'Excel task');

  const template = (await call(account, '/templates', 'POST', { kind: 'PROJECT', sourceId: a.id, name: 'Repeat launch' })).data;
  const instance = (await call(account, '/templates/' + template.id + '/use', 'POST', {})).data;
  assert.equal((await call(account, '/tasks?projectId=' + instance.projectId)).data.total, 1);
  await call(account, '/filters', 'POST', { name: 'Launch', filters: { q: 'Launch' } });
  assert.equal((await call(account, '/workspace')).data.filters.length, 1);

  assert.deepEqual((await call(account, path + '/watch', 'PUT', { watching: true })).data, { watching: true });
  assert.equal((await call(account, path)).data.watchers.length, 1);
  assert.deepEqual((await call(account, path + '/watch', 'PUT', { watching: false })).data, { watching: false });
  assert.equal((await call(account, '/tasks/tags')).data.items.includes('website'), true);
  assert.ok((await call(account, '/tasks/my')).data.sections);
  assert.equal(typeof (await call(account, '/tasks/my/stats')).data.openCount, 'number');
  assert.equal(typeof (await call(account, '/dashboard?projectId=' + a.id)).data.completionPct, 'number');
  assert.ok(Array.isArray((await call(account, '/dashboard')).data.byIssueType));

  // Sprints, Releases, and Worklog + Timesheet tests
  const sprint1 = (await call(account, '/projects/' + b.id + '/sprints', 'POST', { name: 'Sprint 1', goal: 'Ship launch' })).data;
  const sprint2 = (await call(account, '/projects/' + b.id + '/sprints', 'POST', { name: 'Sprint 2' })).data;
  await call(account, '/projects/' + b.id + '/sprints/' + sprint1.id, 'PATCH', { state: 'ACTIVE', startDate: '2026-12-01', endDate: '2026-12-14' });
  await call(account, '/projects/' + b.id + '/sprints/' + sprint2.id, 'PATCH', { state: 'ACTIVE' }, 409);

  const rel1 = (await call(account, '/projects/' + b.id + '/releases', 'POST', { name: 'v1.0.0', releaseDate: '2026-12-20' })).data;
  const taskBeforeSprint = (await call(account, path)).data;
  await call(account, path, 'PATCH', { version: taskBeforeSprint.version, sprintId: sprint1.id, releaseId: rel1.id });
  assert.equal((await call(account, '/tasks?projectId=' + b.id + '&sprintId=' + sprint1.id)).data.items[0].id, task.id);
  await call(account, '/projects/' + b.id + '/sprints/' + sprint1.id + '/complete', 'POST', { targetSprintId: sprint2.id });
  assert.equal((await call(account, path)).data.sprintId, sprint2.id);

  await call(account, '/projects/' + b.id + '/releases/' + rel1.id, 'PATCH', { status: 'RELEASED' });
  const releases = (await call(account, '/projects/' + b.id + '/releases')).data;
  assert.equal(releases[0].status, 'RELEASED');

  const log = (await call(account, path + '/worklogs', 'POST', { minutes: 90, note: 'Implemented workflow' })).data;
  assert.equal((await call(account, path)).data.actualMinutes, 90);
  const sheetRes = (await call(account, '/timesheet?projectId=' + b.id)).data;
  assert.equal(sheetRes.grandTotalMinutes, 90);
  await call(account, path + '/worklogs/' + log.id, 'DELETE');
  assert.equal((await call(account, path)).data.actualMinutes, 0);

  const draft = (await call(account, '/tasks', 'POST', { title: 'Temp draft', draft: true })).data;
  await call(account, '/tasks/' + draft.id, 'DELETE');
  await call(account, '/tasks/' + draft.id, 'GET', undefined, 404);

  const directMember = (await call(account, '/members', 'POST', {
    name: 'Direct Teammate', email: 'direct@example.test', password: 'super-long-test-password',
  })).data;
  assert.equal(directMember.role, 'MEMBER');
  await call(guest, '/members', 'POST', {
    name: 'Denied', email: 'denied@example.test', password: 'super-long-test-password',
  }, 403);
  await call(guest, '/dashboard', 'GET', undefined, 403);
  await call(guest, '/templates', 'GET', undefined, 403);
  await call(guest, '/imports/preview', 'POST', undefined, 403);

  assert.deepEqual((await call({}, '/auth/status')).data, { hasWorkspace: true, workspaceName: 'Workspace', hasOwner: true });
  await call({}, '/auth/register', 'POST', { name: 'Dup', email: 'owner@example.test', password: 'super-long-test-password' }, 409);
  const selfSession: Session = {};
  const selfRegistered = (await call(selfSession, '/auth/register', 'POST', {
    name: 'Self Registered', email: 'self@example.test', password: 'super-long-test-password', timezone: 'UTC',
  })).data;
  assert.equal(selfRegistered.role, 'MEMBER');
  assert.equal(selfRegistered.workspaceId, created.id);
  assert.equal((await call(selfSession, '/auth/session')).data.id, selfRegistered.id);

  // Knowledge Bases & Articles workflow
  const kb = (await call(account, '/knowledge/bases', 'POST', {
    name: 'Engineering Docs', key: 'ENGDOC', description: 'Architecture and specs', projectIds: [b.id],
  })).data;
  assert.equal(kb.key, 'ENGDOC');

  const rootArticle = (await call(account, '/knowledge/articles', 'POST', {
    knowledgeBaseId: kb.id,
    title: 'System Architecture',
    body: '# Overview\nInitial doc',
    tags: ['architecture'],
    linkedTaskIds: [task.id],
  })).data;
  assert.equal(rootArticle.articleKey, 'ENGDOC-1');

  const childArticle = (await call(account, '/knowledge/articles', 'POST', {
    knowledgeBaseId: kb.id,
    parentId: rootArticle.id,
    title: 'API Contracts',
    body: 'Endpoint specs',
  })).data;
  assert.equal(childArticle.articleKey, 'ENGDOC-2');

  const updatedRoot = (await call(account, '/knowledge/articles/ENGDOC-1', 'PATCH', {
    version: rootArticle.version,
    title: 'System Architecture v2',
    body: '# Overview\nUpdated architecture notes',
  })).data;
  assert.equal(updatedRoot.version, 2);
  assert.equal(updatedRoot.revisions.length, 2);

  const firstRev = updatedRoot.revisions.find((r: { version: number }) => r.version === 1)!;
  const restored = (await call(account, '/knowledge/articles/ENGDOC-1/revisions/' + firstRev.id + '/restore', 'POST')).data;
  assert.equal(restored.version, 3);
  assert.equal(restored.title, 'System Architecture');

  await call(selfSession, '/knowledge/articles/ENGDOC-1/comments', 'POST', { body: 'Great docs!', mentions: [] });
  const detailCheck = (await call(account, '/knowledge/articles/ENGDOC-1')).data;
  assert.equal(detailCheck.comments.length, 1);
  assert.equal(detailCheck.children.length, 1);
  assert.equal(detailCheck.linkedTasks[0].task.id, task.id);

  const taskWithArticle = (await call(account, path)).data;
  assert.equal(taskWithArticle.linkedArticles.length, 1);
  assert.equal(taskWithArticle.linkedArticles[0].article.articleKey, 'ENGDOC-1');

  const kbTreeRes = (await call(account, '/knowledge/bases/ENGDOC')).data;
  assert.equal(kbTreeRes.articles.length, 2);

  // Teams, Project Roles & Permission Matrix workflows
  const qaTeam = (await call(account, '/teams', 'POST', {
    name: 'Quality Assurance',
    key: 'QA',
    description: 'Verification and release QA',
    leadId: owner.id,
    memberIds: [selfRegistered.id],
  })).data;
  assert.equal(qaTeam.key, 'QA');
  assert.equal(qaTeam.members.length, 2);

  const wsSnapshot = (await call(account, '/workspace')).data;
  const contribRole = wsSnapshot.projectRoles.find((r: { key: string }) => r.key === 'CONTRIBUTOR')!;
  assert.ok(contribRole);

  // Grant QA Team CONTRIBUTOR access to project `a` (where task belongs? Note: task was moved to `b`, create a task in `a` owned by owner)
  const qaProjectTask = (await call(account, '/tasks', 'POST', {
    title: 'Verify Checkout Flow',
    projectId: a.id,
    teamId: qaTeam.id,
  })).data;
  assert.equal(qaProjectTask.teamId, qaTeam.id);
  assert.equal((await call(account, `/tasks?teamId=${qaTeam.id}`)).data.items.some((i: { id: string }) => i.id === qaProjectTask.id), true);

  // Self-registered user initially has no access to project `a`
  await call(selfSession, `/tasks/${qaProjectTask.id}`, 'GET', undefined, 404);
  await call(account, `/projects/${a.id}/team-access/${qaTeam.id}`, 'PUT', { roleId: contribRole.id });

  // Now self-registered user can read & transition status via Team CONTRIBUTOR role, but cannot edit title
  const viewedViaTeam = (await call(selfSession, `/tasks/${qaProjectTask.id}`)).data;
  assert.equal(viewedViaTeam.canEdit, false);
  assert.equal(viewedViaTeam.canTransition, true);
  await call(selfSession, `/tasks/${qaProjectTask.id}`, 'PATCH', {
    version: viewedViaTeam.version,
    title: 'Unauthorized title change',
  }, 404);
  const transitionedViaTeam = (await call(selfSession, `/tasks/${qaProjectTask.id}`, 'PATCH', {
    version: viewedViaTeam.version,
    statusId: todo.id,
  })).data;
  assert.equal(transitionedViaTeam.statusId, todo.id);

  // Custom Project Role + cleanup
  const customRole = (await call(account, '/project-roles', 'POST', {
    name: 'Triage Lead',
    permissions: ['BROWSE_PROJECT', 'EDIT_ISSUES'],
  })).data;
  await call(account, `/project-roles/${customRole.id}`, 'PATCH', {
    permissions: ['BROWSE_PROJECT', 'CREATE_ISSUES', 'EDIT_ISSUES', 'TRANSITION_ISSUES'],
  });
  await call(account, `/project-roles/${customRole.id}`, 'DELETE');

  // Workspace Role promotion (ADMIN) & Workspace Permission Matrix enforcement
  await call(selfSession, '/dashboard', 'GET', undefined, 403);
  const promoted = (await call(account, `/members/${selfRegistered.id}/role`, 'PATCH', { role: 'ADMIN' })).data;
  assert.equal(promoted.role, 'ADMIN');
  assert.equal((await call(selfSession, '/dashboard')).response.status, 200);
  await call(guest, '/dashboard', 'GET', undefined, 403);

  // Knowledge Base team linking & article filter by teamId
  const qaKb = (await call(account, '/knowledge/bases', 'POST', {
    name: 'QA Runbooks',
    key: 'QADB',
    teamIds: [qaTeam.id],
  })).data;
  await call(account, '/knowledge/articles', 'POST', {
    knowledgeBaseId: qaKb.id,
    title: 'Smoke Test Playbook',
    body: 'Checklist before release',
  });
  assert.equal((await call(account, `/knowledge/articles?teamId=${qaTeam.id}`)).data.total, 1);

  // User profile avatar upload, serve, validation & remove
  const badAvatar = new FormData();
  badAvatar.set('file', new Blob(['not a png'], { type: 'image/png' }), 'fake.png');
  await call(account, '/profile/avatar', 'POST', badAvatar, 400);

  const tinyPng = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
    0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00,
    0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
    0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49,
    0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
  ]);
  const avatarForm = new FormData();
  avatarForm.set('file', new Blob([tinyPng], { type: 'image/png' }), 'avatar.png');
  const uploadedAvatar = (await call(account, '/profile/avatar', 'POST', avatarForm)).data;
  assert.ok(uploadedAvatar.avatarUrl?.startsWith(`/api/v1/users/${owner.id}/avatar?v=`));
  const fetchedAvatar = await fetch(base + `/users/${owner.id}/avatar`, {
    headers: { cookie: guest.cookie! },
  });
  assert.equal(fetchedAvatar.status, 200);
  assert.equal(fetchedAvatar.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await fetchedAvatar.arrayBuffer()), tinyPng);
  const removedAvatar = (await call(account, '/profile/avatar', 'DELETE')).data;
  assert.equal(removedAvatar.avatarUrl, null);
  await call(guest, `/users/${owner.id}/avatar`, 'GET', undefined, 404);

  // Jira Business Custom Workspace URL Slug, Public Base URL & Branding Logo
  await call(account, '/workspace/branding', 'PATCH', { slug: 'settings' }, 400);
  await call(account, '/workspace/branding', 'PATCH', { publicUrl: 'ftp://invalid.example.com' }, 400);
  await call(guest, '/workspace/branding', 'PATCH', { slug: 'hacked' }, 403);
  const branded = (await call(account, '/workspace/branding', 'PATCH', {
    name: 'Acme Engineering',
    slug: 'acme-eng',
    publicUrl: 'https://tasks.acme.example/',
    brandColor: '#1e40af',
  })).data;
  assert.equal(branded.slug, 'acme-eng');
  assert.equal(branded.publicUrl, 'https://tasks.acme.example');
  assert.equal(branded.brandColor, '#1e40af');

  const logoForm = new FormData();
  logoForm.set('file', new Blob([tinyPng], { type: 'image/png' }), 'logo.png');
  const uploadedLogo = (await call(account, '/workspace/logo', 'POST', logoForm)).data;
  assert.ok(uploadedLogo.logoUrl?.startsWith('/api/v1/auth/branding/logo?v='));

  const publicBranding = (await call({}, '/auth/branding')).data;
  assert.equal(publicBranding.name, 'Acme Engineering');
  assert.equal(publicBranding.slug, 'acme-eng');
  assert.equal(publicBranding.publicUrl, 'https://tasks.acme.example');
  const fetchedLogo = await fetch(base + '/auth/branding/logo');
  assert.equal(fetchedLogo.status, 200);
  assert.deepEqual(Buffer.from(await fetchedLogo.arrayBuffer()), tinyPng);
  await call(account, '/workspace/logo', 'DELETE');
  await call({}, '/auth/branding/logo', 'GET', undefined, 404);

  // Advanced Workflow Engine: Per-project Workflows, Categories, Strict Transitions, Validators, Board Columns & Automations
  const engWf = (await call(account, '/workflows', 'POST', {
    name: 'Engineering Flow',
    preset: 'SOFTWARE',
    enforceTransitions: true,
  })).data;
  const wfBacklog = engWf.statuses.find((s: { name: string }) => s.name === 'Backlog');
  const wfInDev = engWf.statuses.find((s: { name: string }) => s.name === 'In Dev');
  const wfCodeReview = engWf.statuses.find((s: { name: string }) => s.name === 'Code Review');
  const wfCompleted = engWf.statuses.find((s: { name: string }) => s.name === 'Completed');
  assert.equal(wfBacklog.category, 'TODO');
  assert.equal(wfInDev.category, 'IN_PROGRESS');
  assert.equal(wfCompleted.category, 'DONE');

  const wfProj = (await call(account, '/projects', 'POST', {
    name: 'Platform Core',
    key: 'PLAT',
    swimlaneMode: 'EPIC',
  })).data;
  await call(account, `/projects/${wfProj.id}/workflow`, 'PUT', { workflowId: engWf.id });
  await call(account, `/projects/${wfProj.id}`, 'PATCH', { swimlaneMode: 'ASSIGNEE' });

  await call(account, `/workflows/${engWf.id}/transitions`, 'POST', {
    name: 'Start Dev',
    fromStatusId: wfBacklog.id,
    toStatusId: wfInDev.id,
    allowedRoleKeys: ['OWNER', 'EDITOR'],
    requireAssignee: true,
  });
  await call(account, `/workflows/${engWf.id}/transitions`, 'POST', {
    name: 'Complete Story',
    fromStatusId: wfInDev.id,
    toStatusId: wfCompleted.id,
    requireOpenSubtasksDone: true,
    requireBlockersResolved: true,
    requireResolution: true,
    promptComment: true,
  });

  // Board column mapping & WIP limits
  const boardCols = (await call(account, `/projects/${wfProj.id}/board-columns`, 'PUT', {
    columns: [
      { name: 'Queue', statusIds: [wfBacklog.id], wipLimit: null },
      { name: 'Active Build', statusIds: [wfInDev.id, wfCodeReview.id], wipLimit: 2 },
      { name: 'Done', statusIds: [wfCompleted.id], wipLimit: null },
    ],
  })).data;
  assert.equal(boardCols.length, 3);
  assert.equal(boardCols[1].wipLimit, 2);
  assert.deepEqual(boardCols[1].statusIds, [wfInDev.id, wfCodeReview.id]);

  // Permission checks: non-admin members cannot read/modify automations, workflows, branding, or role matrix
  await call(guest, '/automations', 'GET', undefined, 403);
  await call(guest, '/automations', 'POST', {
    name: 'Unauthorized rule',
    triggerType: 'TASK_CREATED',
    actionType: 'ADD_TAG',
    actionConfig: { tag: 'x' },
  }, 403);
  await call(guest, '/workflows', 'POST', { name: 'Unauthorized WF' }, 403);
  await call(guest, '/workspace/permissions', 'PATCH', { memberPermissions: ['MANAGE_WORKSPACE'] }, 403);
  const guestWs = (await call(guest, '/workspace')).data;
  assert.deepEqual(guestWs.automations, []);

  // Automation: TASK_CREATED -> ADD_TAG
  await call(account, '/automations', 'POST', {
    name: 'Auto-tag new platform issues',
    projectId: wfProj.id,
    triggerType: 'TASK_CREATED',
    actionType: 'ADD_TAG',
    actionConfig: { tag: 'triaged' },
  });

  const wfStory = (await call(account, '/tasks', 'POST', {
    projectId: wfProj.id,
    title: 'Build workflow engine',
    issueType: 'STORY',
    statusId: wfBacklog.id,
  })).data;
  assert.ok(wfStory.tags.includes('triaged'));
  assert.equal(wfStory.inProgressAt, null);

  // Strict workflow blocks unconfigured jump Backlog -> Completed
  await call(account, `/tasks/${wfStory.id}`, 'PATCH', {
    version: wfStory.version,
    statusId: wfCompleted.id,
  }, 400);

  // Validator requireAssignee blocks Backlog -> In Dev without assignee
  await call(account, `/tasks/${wfStory.id}`, 'PATCH', {
    version: wfStory.version,
    statusId: wfInDev.id,
  }, 400);

  const startedStory = (await call(account, `/tasks/${wfStory.id}`, 'PATCH', {
    version: wfStory.version,
    statusId: wfInDev.id,
    assigneeId: owner.id,
  })).data;
  assert.ok(startedStory.inProgressAt);

  // Add open subtask and blocker, verify requireOpenSubtasksDone & requireBlockersResolved
  const wfSub = (await call(account, '/tasks', 'POST', {
    projectId: wfProj.id,
    parentId: wfStory.id,
    title: 'Write validator checks',
    issueType: 'SUBTASK',
    statusId: wfInDev.id,
  })).data;
  const wfBlocker = (await call(account, '/tasks', 'POST', {
    projectId: wfProj.id,
    title: 'Finish DB migration',
    issueType: 'TASK',
    statusId: wfInDev.id,
  })).data;
  await call(account, `/tasks/${wfStory.id}/dependencies/${wfBlocker.id}`, 'PUT');

  await call(account, `/tasks/${wfStory.id}`, 'PATCH', {
    version: startedStory.version,
    statusId: wfCompleted.id,
    resolution: 'FIXED',
  }, 400);

  // Complete subtask
  await call(account, `/tasks/${wfSub.id}`, 'PATCH', {
    version: wfSub.version,
    statusId: wfCompleted.id,
    resolution: 'DONE',
  });

  // Still blocked by open blocker
  await call(account, `/tasks/${wfStory.id}`, 'PATCH', {
    version: startedStory.version,
    statusId: wfCompleted.id,
    resolution: 'FIXED',
  }, 400);

  // Complete blocker
  await call(account, `/tasks/${wfBlocker.id}`, 'PATCH', {
    version: wfBlocker.version,
    statusId: wfCompleted.id,
    resolution: 'FIXED',
  });

  // Missing resolution blocks completion
  await call(account, `/tasks/${wfStory.id}`, 'PATCH', {
    version: startedStory.version,
    statusId: wfCompleted.id,
  }, 400);

  // Full valid transition with resolution + comment
  const finishedStory = (await call(account, `/tasks/${wfStory.id}`, 'PATCH', {
    version: startedStory.version,
    statusId: wfCompleted.id,
    resolution: 'FIXED',
    transitionComment: 'Shipped with transition screen.',
  })).data;
  assert.equal(finishedStory.resolution, 'FIXED');
  const storyComments = (await call(account, `/tasks/${wfStory.id}/comments`)).data.items;
  assert.ok(storyComments.some((c: { body: string }) => c.body === 'Shipped with transition screen.'));

  // Automation: STATUS_CHANGED -> AUTO_CLOSE_PARENT
  await call(account, '/automations', 'POST', {
    name: 'Auto-close parent on subtask completion',
    projectId: wfProj.id,
    triggerType: 'STATUS_CHANGED',
    triggerStatusId: wfCompleted.id,
    actionType: 'AUTO_CLOSE_PARENT',
  });
  const autoParent = (await call(account, '/tasks', 'POST', {
    projectId: wfProj.id,
    title: 'Auto parent task',
    issueType: 'TASK',
    statusId: wfInDev.id,
    assigneeId: owner.id,
  })).data;
  const autoChild = (await call(account, '/tasks', 'POST', {
    projectId: wfProj.id,
    parentId: autoParent.id,
    title: 'Last subtask',
    issueType: 'SUBTASK',
    statusId: wfInDev.id,
  })).data;
  await call(account, `/tasks/${autoChild.id}`, 'PATCH', {
    version: autoChild.version,
    statusId: wfCompleted.id,
    resolution: 'DONE',
  });
  const parentAfterAuto = (await call(account, `/tasks/${autoParent.id}`)).data;
  assert.equal(parentAfterAuto.statusId, wfCompleted.id);

  // Error Monitoring & Observability (Sentry webhook -> deduplicated Bug -> Auto-Resolve Sync & Manual From-Alert)
  await call(guest, '/integrations/monitoring', 'POST', {
    provider: 'SENTRY',
    name: 'Guest should not manage',
    projectId: wfProj.id,
  }, 403);

  const releaseV241 = (await call(account, `/projects/${wfProj.id}/releases`, 'POST', {
    name: 'v2.4.1',
    description: 'Production release',
  })).data;

  const sentryIntegration = (await call(account, '/integrations/monitoring', 'POST', {
    provider: 'SENTRY',
    name: 'Sentry Production',
    projectId: wfProj.id,
    externalBaseUrl: 'https://sentry.example.invalid',
    apiToken: 'sntrys-test-secret-token',
    autoCreateBugs: true,
    autoResolveSync: true,
    defaultAssigneeId: owner.id,
  })).data;
  assert.equal(sentryIntegration.hasApiToken, true);
  assert.equal('apiToken' in sentryIntegration, false);
  assert.ok(sentryIntegration.webhookSecret);

  // Wrong webhook secret is rejected
  await call({}, `/webhooks/monitoring/${sentryIntegration.id}/invalid-secret`, 'POST', {
    title: 'Unauthorized error',
  }, 401);

  // Valid Sentry webhook payload creates BUG with release auto-match & stack trace
  const webhookCreated = (await call({}, `/webhooks/monitoring/${sentryIntegration.id}/${sentryIntegration.webhookSecret}`, 'POST', {
    data: {
      issue: {
        id: '99887766',
        shortId: 'PLAT-ERR-1',
        title: 'TypeError: Cannot read properties of undefined (reading id)',
        level: 'fatal',
        culprit: 'src/checkout/payment.ts in processPayment',
        count: 15,
        userCount: 6,
        permalink: 'https://sentry.example.invalid/issues/99887766/',
      },
      event: {
        environment: 'production',
        release: { version: 'v2.4.1' },
        exception: {
          values: [
            {
              type: 'TypeError',
              value: 'Cannot read properties of undefined (reading id)',
              stacktrace: {
                frames: [
                  { filename: 'src/routes/checkout.ts', function: 'handlePost', lineno: 18, colno: 5 },
                  { filename: 'src/checkout/payment.ts', function: 'processPayment', lineno: 44, colno: 12 },
                ],
              },
            },
          ],
        },
      },
    },
  }, 200)).data;
  assert.equal(webhookCreated.status, 'created');
  assert.ok(webhookCreated.taskId);

  const sentryBug = (await call(account, `/tasks/${webhookCreated.taskId}`)).data;
  assert.equal(sentryBug.issueType, 'BUG');
  assert.equal(sentryBug.priority, 'CRITICAL');
  assert.equal(sentryBug.releaseId, releaseV241.id);
  assert.equal(sentryBug.monitoringAlerts.length, 1);
  assert.equal(sentryBug.monitoringAlerts[0].externalIssueId, '99887766');
  assert.equal(sentryBug.monitoringAlerts[0].occurrenceCount, 15);
  assert.equal(sentryBug.monitoringAlerts[0].affectedUsers, 6);
  assert.equal(sentryBug.monitoringAlerts[0].externalStatus, 'UNRESOLVED');
  assert.ok(sentryBug.monitoringAlerts[0].stackTrace.includes('processPayment (src/checkout/payment.ts:44:12)'));

  // Duplicate webhook updates occurrence & user counters on existing Bug instead of creating duplicate
  const webhookDedup = (await call({}, `/webhooks/monitoring/${sentryIntegration.id}/${sentryIntegration.webhookSecret}`, 'POST', {
    data: {
      issue: {
        id: '99887766',
        shortId: 'PLAT-ERR-1',
        title: 'TypeError: Cannot read properties of undefined (reading id)',
        count: 27,
        userCount: 10,
      },
    },
  }, 200)).data;
  assert.equal(webhookDedup.status, 'deduplicated');
  assert.equal(webhookDedup.taskId, webhookCreated.taskId);

  const bugAfterDedup = (await call(account, `/tasks/${webhookCreated.taskId}`)).data;
  assert.equal(bugAfterDedup.monitoringAlerts[0].occurrenceCount, 27);
  assert.equal(bugAfterDedup.monitoringAlerts[0].affectedUsers, 10);

  // Closing the Bug auto-resolves the linked alert and records lastSyncedAt
  const bugInDev = (await call(account, `/tasks/${webhookCreated.taskId}`, 'PATCH', {
    version: bugAfterDedup.version,
    statusId: wfInDev.id,
    assigneeId: owner.id,
  })).data;
  await call(account, `/tasks/${webhookCreated.taskId}`, 'PATCH', {
    version: bugInDev.version,
    statusId: wfCompleted.id,
    resolution: 'FIXED',
  });
  const bugAfterClose = (await call(account, `/tasks/${webhookCreated.taskId}`)).data;
  assert.equal(bugAfterClose.statusId, wfCompleted.id);
  assert.equal(bugAfterClose.monitoringAlerts[0].externalStatus, 'RESOLVED');
  assert.ok(bugAfterClose.monitoringAlerts[0].lastSyncedAt);

  // Manual creation from pasted stack trace
  const manualAlertRes = (await call(account, '/tasks/from-alert', 'POST', {
    projectId: wfProj.id,
    provider: 'DATADOG',
    title: 'Database pool exhausted',
    environment: 'staging',
    level: 'error',
    occurrenceCount: 42,
    affectedUsers: 11,
    stackTrace: 'Error: Pool exhausted\n  at acquireConnection (db/pool.ts:91:7)',
  })).data;
  assert.equal(manualAlertRes.created, true);
  const manualBug = (await call(account, `/tasks/${manualAlertRes.taskId}`)).data;
  assert.equal(manualBug.issueType, 'BUG');
  assert.equal(manualBug.monitoringAlerts[0].provider, 'DATADOG');
  assert.equal(manualBug.monitoringAlerts[0].occurrenceCount, 42);

  // Direct Sentry API discovery & sync (subdomain org inference + project sync + deduplication)
  const syncIntegration = (await call(account, '/integrations/monitoring', 'POST', {
    provider: 'SENTRY',
    name: 'Sentry REST Sync',
    projectId: wfProj.id,
    externalBaseUrl: 'https://mock-org.sentry.io/issues/',
    apiToken: 'sntryu_mock_token',
  })).data;
  assert.equal(syncIntegration.externalBaseUrl, 'https://mock-org.sentry.io');
  assert.equal(syncIntegration.externalOrgSlug, 'mock-org');

  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.startsWith('https://mock-org.sentry.io/api/0/projects/mock-org/web-api/issues/') && url.includes('cursor=page2')) {
      return new Response(
        JSON.stringify([
          {
            id: '55443323',
            shortId: 'API-92',
            title: 'RangeError: Invalid array length',
            level: 'warning',
            culprit: 'src/pagination.ts',
            count: 4,
            userCount: 2,
            permalink: 'https://mock-org.sentry.io/issues/55443323/',
          },
        ]),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }
    if (url.startsWith('https://mock-org.sentry.io/api/0/projects/mock-org/web-api/issues/')) {
      return new Response(
        JSON.stringify([
          {
            id: '55443322',
            shortId: 'API-91',
            title: 'ReferenceError: config is not defined',
            level: 'error',
            culprit: 'src/server.ts in bootstrap',
            count: 8,
            userCount: 3,
            permalink: 'https://mock-org.sentry.io/issues/55443322/',
          },
        ]),
        {
          status: 200,
          headers: {
            'content-type': 'application/json',
            // Sentry Cloud returns sentry.io in Link header even when called on <org>.sentry.io
            link: '<https://sentry.io/api/0/projects/mock-org/web-api/issues/?cursor=page2>; rel="next"; results="true"; cursor="page2"',
          },
        },
      );
    }
    if (url === 'https://mock-org.sentry.io/api/0/projects/') {
      return new Response(
        JSON.stringify([
          { slug: 'web-api', name: 'Web API', organization: { slug: 'mock-org' } },
          { slug: 'other-app', name: 'Other App', organization: { slug: 'other-org' } },
        ]),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }
    if (url.startsWith('https://mock-org.sentry.io/api/0/issues/55443322/events/latest/')) {
      return new Response(
        JSON.stringify({
          environment: 'production',
          release: { version: 'v2.4.1' },
          exception: {
            values: [
              {
                type: 'ReferenceError',
                value: 'config is not defined',
                stacktrace: {
                  frames: [{ filename: 'src/server.ts', function: 'bootstrap', lineno: 12, colno: 4 }],
                },
              },
            ],
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }
    return origFetch(input, init);
  }) as typeof fetch;

  try {
    const discovered = (await call(account, `/integrations/monitoring/${syncIntegration.id}/sentry-projects`)).data;
    assert.equal(discovered.orgSlug, 'mock-org');
    assert.deepEqual(discovered.projects.map((p: { slug: string }) => p.slug), ['web-api']);

    const firstSync = (await call(account, `/integrations/monitoring/${syncIntegration.id}/sync`, 'POST', {}, 200)).data;
    assert.equal(firstSync.synced, 2);
    assert.equal(firstSync.created, 2);
    assert.equal(firstSync.updated, 0);
    assert.deepEqual(firstSync.scannedProjects, ['mock-org/web-api']);

    const syncedBug = (await call(account, `/tasks/${firstSync.createdKeys[0]}`)).data;
    assert.equal(syncedBug.releaseId, releaseV241.id);
    assert.ok(syncedBug.monitoringAlerts[0].stackTrace.includes('bootstrap (src/server.ts:12:4)'));

    const secondSync = (await call(account, `/integrations/monitoring/${syncIntegration.id}/sync`, 'POST', {}, 200)).data;
    assert.equal(secondSync.created, 0);
    assert.equal(secondSync.updated, 2);

    const listAfterSync = (await call(account, '/integrations/monitoring')).data;
    const updatedRow = listAfterSync.find((row: { id: string }) => row.id === syncIntegration.id);
    assert.ok(updatedRow.lastSyncedAt);
  } finally {
    globalThis.fetch = origFetch;
  }
});
