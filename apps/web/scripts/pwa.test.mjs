import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { gzipSync } from 'node:zlib';
import { catalogModule } from './catalogs.mjs';
import { decodePng } from './icons.mjs';
import { verifyNoise } from './noise-parity.mjs';

const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
const read = (f) => fs.readFileSync(path.join(dist, f));
const pngSize = (buf) => {
  assert.deepEqual([...buf.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
};

test('packed catalogs restore every original label, optional field, coordinate and index', async () => {
  for (const name of ['chars', 'decor']) {
    const original = JSON.parse(read(`../src/art/${name}.json`).toString());
    const trees = name === 'decor' ? JSON.parse(read('../src/art/trees.json').toString()) : undefined;
    const code = catalogModule(
      original,
      (packed) => {
        const asset = fs.readdirSync(path.join(dist, 'assets')).find((file) => /^decor-[\w-]+\.json$/.test(file));
        assert.ok(asset);
        const table = read(`assets/${asset}`);
        assert.equal(table.toString(), packed);
        assert.ok(gzipSync(table).length <= 40 * 1024);
        return JSON.stringify(`data:application/json;base64,${table.toString('base64')}`);
      },
      trees,
    );
    const result = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
    const data = result.default;
    if (name === 'decor') {
      await data.loadItems();
      assert.deepEqual(data.trees, trees);
      delete data.trees;
      delete data.loadItems;
    }
    assert.deepEqual(data, original);
  }
});

test('Spy props use a versioned, size-limited sheet outside the startup shell', () => {
  const files = fs.readdirSync(path.join(dist, 'assets')).filter((f) => /^spy-pieces-[\w-]+\.png$/.test(f));
  assert.equal(files.length, 1);
  const [file] = files;
  const png = read(`assets/${file}`);
  assert.equal(pngSize(png)[0], 256);
  assert.ok(png.length <= 16 * 1024, `Spy props use ${png.length} bytes`);
  assert.ok(!read('index.html').includes(file) && !read('sw.js').includes(file));
});

test('the full privacy table is available offline as versioned, size-limited data', () => {
  const rows = fs.readdirSync(path.join(dist, 'assets')).find((name) => /^privacy-rows-[\w-]+\.txt$/.test(name));
  assert.ok(rows && read('sw.js').includes(`/assets/${rows}`));
  const table = read(`assets/${rows}`);
  assert.deepEqual(
    JSON.parse(new TextDecoder('windows-874', { fatal: true }).decode(table)),
    JSON.parse(read('../src/ui/privacy-rows.json')),
  );
  // 12 KiB: the user approved raising this from 10 KiB on 2026-12-25 so the table can describe task boards, near chat
  // and attachments in full. The table is precached, so the cost is about 2 KB more on each service worker install.
  assert.ok(gzipSync(table).length <= 12 * 1024);
});

test('the first page, player client, owner tools, house festivals, optional team workspace, plans and admin monitor stay within their compressed transfer budgets', () => {
  const html = read('index.html').toString();
  const sw = read('sw.js').toString();
  let total = 0;
  let entry = 0;
  let monitor = 0;
  let workspace = 0;
  let optional = 0;
  let plans = 0;
  let festivals = 0;
  let newYear = 0;
  let ownerTools = 0;
  let githubTools = 0;
  let onceOnly = 0;
  const taskBoards = { Boards: 0, Card: 0, Views: 0, Tools: 0, view: 0 };
  let androidPush = 0;
  let leaveForms = 0;
  let uploads = 0;
  let carry = 0;
  // the lists of the pack pieces are src/art/pack/<group>.json, so their chunks are named after the groups
  const packListName = new RegExp(
    `^(?:${fs
      .readdirSync(new URL('../src/art/pack', import.meta.url))
      .filter((f) => f.endsWith('.json'))
      .map((f) => f.slice(0, -5))
      .join('|')})-[\\w-]+\\.js$`,
  );
  let packLists = 0;
  let usable = 0;
  let meetingReview = 0;
  let transcriptDownload = 0;
  let accountPanel = 0;
  let mailSettings = 0;
  let meetSend = 0;
  let office = 0;
  let areas = 0;
  const manual = { window: 0, th: 0, en: 0 };
  // A separate gzip cap for each explicit workflow, including its styles. The map's
  // project labels and shared work reader are loaded by the world and still count towards total.
  const lazyLimits = {
    // the calendar (ADR 0057): its page with four views, and its forms with the search for a time
    Calendar: 20,
    CalendarForm: 9,
    HouseSettings: 6,
    NewLook: 2,
    EraseAll: 2,
    Visit: 5,
    RecordClip: 3,
    VoiceClip: 2,
    GameGallery: 4,
    GameClub: 5,
    TableEditor: 2,
    MyWork: 3,
    ProjectLinks: 2,
    Schedule: 4,
    DestinationLinks: 1,
    DrawGuessModal: 6,
    // the public news page with its daily summary (docs/updates.md): nobody in a house downloads it
    Updates: 8,
    // who is on leave today and the holiday (ADR 0058): fetched while something is off in the coming days
    OffDays: 2,
  };
  const lazySizes = new Map();
  const startup = read('startup.js').toString();
  let goneRooms = 0;
  const meetPlan = { Strip: 0, Dialog: 0 };
  for (const name of fs.readdirSync(path.join(dist, 'assets'))) {
    if (!/\.(js|css)$/.test(name)) continue;
    const bytes = gzipSync(read(`assets/${name}`)).length;
    const screen = /^([a-zA-Z]+)-[\w-]+\.(?:js|css)$/.exec(name)?.[1];
    if (Object.hasOwn(lazyLimits, screen)) {
      assert.ok(!html.includes(name) && !sw.includes(name) && !startup.includes(name), `${name} must load on demand`);
      lazySizes.set(screen, (lazySizes.get(screen) ?? 0) + bytes);
      if (screen === 'NewLook' || screen === 'EraseAll')
        assert.doesNotMatch(
          read(`assets/${name}`).toString(),
          /(?:from|import)\s*"\.\/House-/,
          'keep the house out of onboarding',
        );
      continue;
    }
    // The manual in the app: its window, and the text of docs/guide in one chunk for each language. Fetched when somebody
    // opens it, never in the shell or precached.
    const book = /^(?:Manual|_virtual_guide-(th|en))-[\w-]+\.(?:js|css)$/.exec(name);
    if (book) {
      assert.ok(
        !html.includes(name) && !sw.includes(name) && !startup.includes(name),
        `${name} must stay out of the shell`,
      );
      manual[book[1] ?? 'window'] += bytes;
      continue;
    }
    // The operator monitor (/admin, ADR 0027) is a lazy chunk that only /admin loads and the service worker never
    // precaches, so players never download it. It has its own budget instead of eating into theirs.
    if (/^Monitor-[\w-]+\.(?:js|css)$/.test(name)) {
      assert.ok(!html.includes(name) && !sw.includes(name), `${name} must stay out of the shell`);
      monitor += bytes;
      continue;
    }
    // Only a primary owner opening the editor or appointment dialog needs these tools.
    if (/^(?:RolesPanel|CoOwner)-[\w-]+\.(?:js|css)$/.test(name)) {
      assert.ok(!html.includes(name) && !sw.includes(name), `${name} must stay out of the shell`);
      ownerTools += bytes;
      continue;
    }
    // The house's GitHub repository list and a chat room's GitHub feeds (ADR 0040): only the owner and the people who
    // manage a room open them, so they load on demand and the service worker never precaches them.
    if (/^GithubRooms-[\w-]+\.(?:js|css)$/.test(name)) {
      assert.ok(!html.includes(name) && !sw.includes(name), `${name} must stay out of the shell`);
      githubTools += bytes;
      continue;
    }
    // Only houses opting in or members opening the calendar download the festival scenes.
    if (/^(?:FestivalPanel|FestivalLayer|festival-state)-[\w-]+\.(?:js|css)$/.test(name)) {
      assert.ok(!html.includes(name) && !sw.includes(name), `${name} must stay out of the shell`);
      festivals += bytes;
      continue;
    }
    // The countdown to New Year is fetched only from 29 December to 2 January.
    if (/^NewYear-[\w-]+\.(?:js|css)$/.test(name)) {
      assert.ok(!html.includes(name) && !sw.includes(name), `${name} must stay out of the shell`);
      newYear += bytes;
      continue;
    }
    // The welcome tour (once per person, ever) and the away card (once per visit, only when something happened) load
    // with their own CSS at the moment they are about to show, so most visits never fetch them and the service
    // worker never precaches them. They have their own budget below instead of eating into the main one.
    if (/^(?:Tour|AwayCard)-[\w-]+\.(?:js|css)$/.test(name)) {
      assert.ok(!html.includes(name) && !sw.includes(name), `${name} must stay out of the shell`);
      onceOnly += bytes;
      continue;
    }
    // The task boards (ADR 0038, 0050) open from the rail button and are never in the shell or precached. The open card,
    // the calendar and the other views, and the windows that are seldom opened are each a chunk of their own.
    // So is the drawing of the view behind a board.
    const part = /^(?:Task(?=[BCVT])|board-)(Boards|Card|Views|Tools|view)-[\w-]+\.(?:js|css)$/.exec(name)?.[1];
    if (part) {
      assert.ok(!html.includes(name) && !sw.includes(name), `${name} must stay out of the shell`);
      taskBoards[part] += bytes;
      continue;
    }
    // The Android app's notification code is loaded by import() only when the page runs inside that app, never on the
    // web, and is never in the shell or precached. It has its own small budget instead of the player total.
    if (/^android-push-[\w-]+\.(?:js|css)$/.test(name)) {
      assert.ok(!html.includes(name) && !sw.includes(name), `${name} must stay out of the shell`);
      androidPush += bytes;
      continue;
    }
    // The lists of the Modern Farm and Modern Exteriors pieces (art/pack/<group>.json, cut by tangwong-art/tools/pack_items.py):
    // one lazy chunk per group, fetched when the decorate panel opens or a house holds one of its pieces, never in the shell.
    if (packListName.test(name)) {
      assert.ok(!html.includes(name) && !sw.includes(name), `${name} must stay out of the shell`);
      packLists += bytes;
      continue;
    }
    // What people use with E and the food or drink in their hands (world/usable.ts): loaded by import() once the house is open,
    // and never in the shell or precached. It has its own small budget instead of the player total.
    if (/^usable-[\w-]+\.js$/.test(name)) {
      assert.ok(!html.includes(name) && !sw.includes(name), `${name} must stay out of the shell`);
      usable += bytes;
      continue;
    }
    // The 3D office (its shapes, shaders and light) loads when someone picks that view of the house, never in the shell or
    // precached. It has its own budget instead of the player total: people who stay on the map never download it.
    if (/^OfficeView-[\w-]+\.(?:js|css)$/.test(name)) {
      assert.ok(!html.includes(name) && !sw.includes(name), `${name} must stay out of the shell`);
      office += bytes;
      continue;
    }
    // A house's areas (ADR 0053): their window with its pictures, fetched when it opens, and the doors between the maps, fetched
    // only by a house that has an area. Never in the shell or precached.
    if (/^(?:AreaPanel|area-door)-[\w-]+\.(?:js|css)$/.test(name)) {
      assert.ok(!html.includes(name) && !sw.includes(name), `${name} must stay out of the shell`);
      areas += bytes;
      continue;
    }
    // The list of deleted rooms in the room builder: fetched when the house has one that can still come back. Never in the
    // shell or precached.
    if (/^GoneRooms-[\w-]+\.(?:js|css)$/.test(name)) {
      assert.ok(!html.includes(name) && !sw.includes(name), `${name} must stay out of the shell`);
      goneRooms += bytes;
      continue;
    }
    // ADR 0044: meeting summaries and transcript export load only when their respective panels open.
    if (/^(?:StandupReview|TranscriptDownload)-[\w-]+\.(?:js|css)$/.test(name)) {
      assert.ok(!html.includes(name) && !sw.includes(name), `${name} must stay out of the shell`);
      if (name.startsWith('StandupReview-')) meetingReview += bytes;
      else transcriptDownload += bytes;
      continue;
    }
    // The leave request window (ADR 0043) opens from the “อื่น ๆ” menu or /ลา as a lazy chunk, never in the shell.
    if (/^LeaveForms-[\w-]+\.(?:js|css)$/.test(name)) {
      assert.ok(!html.includes(name) && !sw.includes(name), `${name} must stay out of the shell`);
      leaveForms += bytes;
      continue;
    }
    // What a card on a board and a leave request (ADR 0056) share: making a photo smaller before it goes up. It comes with
    // one of the two, never in the shell.
    if (/^task-files-[\w-]+\.js$/.test(name)) {
      assert.ok(!html.includes(name) && !sw.includes(name), `${name} must stay out of the shell`);
      uploads += bytes;
      continue;
    }
    // Days as text and weeks as rows of bars, asking the house for the days on show, and carrying something with a mouse or a
    // finger: shared by the views of a board and the calendar (ADR 0057, 0058). It comes with one of the two, never in the
    // shell.
    if (/^drag-[\w-]+\.js$/.test(name)) {
      assert.ok(!html.includes(name) && !sw.includes(name), `${name} must stay out of the shell`);
      carry += bytes;
      continue;
    }
    // The "My account" window opens from the name on the home page as a lazy chunk, never in the shell or precached.
    if (/^AccountPanel-[\w-]+\.(?:js|css)$/.test(name)) {
      assert.ok(!html.includes(name) && !sw.includes(name), `${name} must stay out of the shell`);
      accountPanel += bytes;
      continue;
    }
    // Notices by e-mail (ADR 0055): a group in that window and in the settings of the bell, fetched when one of them opens.
    if (/^MailSettings-[\w-]+\.(?:js|css)$/.test(name)) {
      assert.ok(!html.includes(name) && !sw.includes(name), `${name} must stay out of the shell`);
      mailSettings += bytes;
      continue;
    }
    // Sending meeting action items to a board: the dialog, and the pick lists and month grid it shares with the leave
    // window. They load when the meeting's task tab needs them, never in the shell.
    if (/^(?:MeetSend|LeaveKit)-[\w-]+\.(?:js|css)$/.test(name)) {
      assert.ok(!html.includes(name) && !sw.includes(name), `${name} must stay out of the shell`);
      meetSend += bytes;
      continue;
    }
    // From a meeting to the task board (ADR 0051): the lines in the meeting panel load when a meeting opens in a house
    // with speech, and the window to check and apply a plan when somebody opens one. Never in the shell.
    if (/^MeetPlan(?:Dialog)?-[\w-]+\.(?:js|css)$/.test(name)) {
      assert.ok(!html.includes(name) && !sw.includes(name), `${name} must stay out of the shell`);
      meetPlan[name.startsWith('MeetPlanDialog-') ? 'Dialog' : 'Strip'] += bytes;
      continue;
    }
    // Public pricing and owner billing are independent screens. Opening a house must never fetch them.
    if (/^(?:Pricing|Subscription|plan-copy)-[\w-]+\.(?:js|css)$/.test(name)) {
      assert.ok(!html.includes(name) && !sw.includes(name), `${name} must stay out of the shell`);
      plans += bytes;
      continue;
    }
    // The team workspace has a separate protocol entry and loads only on explicit open.
    if (/^(?:TeamHub|Resources|Executive|Intelligence|Automation)-[\w-]+\.(?:js|css)$/.test(name)) {
      assert.ok(!html.includes(name) && !sw.includes(name), `${name} must stay out of the shell`);
      workspace += bytes;
      // Keep the entire base workspace inside the main player budget.
      if (!name.startsWith('TeamHub-')) {
        optional += bytes;
        continue;
      }
    }
    total += bytes;
    if (html.includes(`/assets/${name}`)) entry += bytes;
  }
  for (const [screen, limit] of Object.entries(lazyLimits)) {
    const bytes = lazySizes.get(screen);
    assert.ok(bytes > 0 && bytes <= limit * 1024, `${screen} on-demand JS + CSS gzip: ${bytes} bytes`);
  }
  assert.ok(manual.window > 0 && manual.window <= 5 * 1024, `manual window JS + CSS gzip: ${manual.window} bytes`);
  // the text grows with the guides: one language for each reader
  for (const lang of ['th', 'en'])
    assert.ok(manual[lang] > 0 && manual[lang] <= 32 * 1024, `manual text (${lang}) gzip: ${manual[lang]} bytes`);
  // 182 KiB: the builder's owned-room rule and door aim in the first page's map engine, 181.4 KiB on Node 24 (2027-01-01)
  assert.ok(entry > 0 && entry <= 182 * 1024, `entry JS + CSS gzip: ${entry} bytes`);
  assert.ok(packLists <= 120 * 1024, `pack lists JS gzip: ${packLists} bytes`);
  // 5 KiB: the review shows the message as Slack will lay it out, and copies it with that layout (2026-12-30)
  assert.ok(meetingReview > 0 && meetingReview <= 5 * 1024, `meeting review JS + CSS gzip: ${meetingReview} bytes`);
  assert.ok(
    transcriptDownload > 0 && transcriptDownload <= 2 * 1024,
    `transcript export JS + CSS gzip: ${transcriptDownload} bytes`,
  );
  assert.ok(usable > 0 && usable <= 4 * 1024, `usable things JS gzip: ${usable} bytes`);
  // the whole way of a request, its documents, stand-ins and the house's rules (ADR 0056): 23 kB at the time of writing
  assert.ok(leaveForms > 0 && leaveForms <= 24 * 1024, `leave forms JS + CSS gzip: ${leaveForms} bytes`);
  assert.ok(uploads <= 1024, `files for a card or a leave request, JS gzip: ${uploads} bytes`);
  assert.ok(carry > 0 && carry <= 3 * 1024, `days and carrying, JS gzip: ${carry} bytes`);
  assert.ok(accountPanel > 0 && accountPanel <= 4 * 1024, `account window JS + CSS gzip: ${accountPanel} bytes`);
  assert.ok(mailSettings > 0 && mailSettings <= 4 * 1024, `e-mail settings JS + CSS gzip: ${mailSettings} bytes`);
  assert.ok(meetSend > 0 && meetSend <= 8 * 1024, `send to board + shared pick lists gzip: ${meetSend} bytes`);
  assert.ok(office > 0 && office <= 52 * 1024, `3D office JS + CSS gzip: ${office} bytes`);
  assert.ok(areas > 0 && areas <= 14 * 1024, `areas beside the house, JS + CSS gzip: ${areas} bytes`);
  assert.ok(goneRooms > 0 && goneRooms <= 2 * 1024, `deleted rooms JS + CSS gzip: ${goneRooms} bytes`);
  for (const [part, max] of Object.entries({ Strip: 5, Dialog: 10 }))
    assert.ok(
      meetPlan[part] > 0 && meetPlan[part] <= max * 1024,
      `meeting to board, ${part}: JS + CSS gzip: ${meetPlan[part]} bytes`,
    );
  for (const [part, max] of Object.entries({ Boards: 36, Card: 24, Views: 30, Tools: 30, view: 5 }))
    assert.ok(
      taskBoards[part] > 0 && taskBoards[part] <= max * 1024,
      `task boards, ${part}: JS + CSS gzip: ${taskBoards[part]} bytes`,
    );
  assert.ok(androidPush > 0 && androidPush <= 2 * 1024, `Android notification chunk gzip: ${androidPush} bytes`);
  assert.ok(githubTools <= 8 * 1024, `GitHub chat settings JS + CSS gzip: ${githubTools} bytes`);
  assert.ok(onceOnly <= 12 * 1024, `tour + away card JS + CSS gzip: ${onceOnly} bytes`);
  // the calendar (ADR 0057) has 1.4 kB in here: its notices, its links and its way in (2027-01-01)
  // 720 KiB: cars, fight mode, farm poses and usable things outgrew 640 KiB (2026-12-29)
  // 728 KiB: 724 KiB was full again after the leave flow and stumps fixes, and the measured house clock adds 49 B over it (2027-01-01)
  // 737 KiB: the สีไหนเอ่ย table, loaded on demand, adds about 9 KiB (2027-01-01)
  // 740 KiB: the warning when furniture closes a way, loaded with decorating, adds about 3 KiB (2027-01-01)
  // 742 KiB: the builder's owned-room rule and door aim add about 1.4 KiB to the player client (2027-01-01)
  // 743 KiB: leave and holidays at the rooms and beside people (ADR 0058) add about 0.7 KiB to the lists and the map (2027-01-01)
  // 746 KiB: GitHub rows now ship with chat (they arrived after the history and left it scrolled up), about 2.5 KiB (2027-01-02)
  // 748 KiB: a how-to page for every game, new tables from the games window and closing one from its card (2027-01-02)
  assert.ok(total <= 748 * 1024, `player JS + CSS gzip: ${total} bytes`);
  assert.ok(workspace > 0 && workspace <= 48 * 1024, `team workspace JS + CSS gzip: ${workspace} bytes`);
  assert.ok(optional > 0 && optional <= 18 * 1024, `on-demand management tools gzip: ${optional} bytes`);
  assert.ok(ownerTools > 0 && ownerTools <= 5 * 1024, `on-demand owner tools gzip: ${ownerTools} bytes`);
  assert.ok(festivals > 0 && festivals <= 22 * 1024, `on-demand house festivals gzip: ${festivals} bytes`);
  assert.ok(newYear > 0 && newYear <= 14 * 1024, `New Year countdown JS + CSS gzip: ${newYear} bytes`);
  assert.ok(plans > 0 && plans <= 16 * 1024, `on-demand pricing and subscription gzip: ${plans} bytes`);
  assert.ok(monitor > 0 && monitor <= 32 * 1024, `admin monitor JS + CSS gzip: ${monitor} bytes`);
});

test('speech runs on demand with same-origin processors and the package notices', () => {
  const shell = read('index.html') + read('sw.js').toString();
  for (const name of ['LICENSE', 'NOTICE']) {
    assert.ok(read(`licenses/poopeyasr/${name}.txt`).length > 0);
  }
  const assets = fs.readdirSync(path.join(dist, 'assets'));
  const panel = assets.find((name) => /^DailyWorkPanel-[\w-]+\.js$/.test(name));
  assert.ok(panel && !shell.includes(panel), 'load tracking on demand');
  for (const marker of ['weights.paxalabs.com', 'registerProcessor(', 'WebAssembly.']) {
    const file = assets.find((asset) => asset.endsWith('.js') && read(`assets/${asset}`).includes(marker));
    assert.ok(file && !shell.includes(file), marker);
  }
  assert.ok(!assets.some((name) => name.endsWith('.safetensors')));
});

test('the speech worker fetches the original CPU kernel as a separate lazy asset', async () => {
  const entry = createRequire(import.meta.url).resolve('@paxalabs/poopeyasr');
  const { KERNELS } = await import(new URL('kernels.js', pathToFileURL(entry)));
  const assets = fs.readdirSync(path.join(dist, 'assets'));
  const wasm = assets.find((name) => /^speech-[a-f0-9]{16}\.wasm$/.test(name));
  assert.ok(wasm && !read('index.html').includes(wasm) && !read('sw.js').includes(wasm));
  assert.deepEqual(read(`assets/${wasm}`), Buffer.from(KERNELS, 'base64'));
  const worker = assets.find((name) => /^worker-[\w-]+\.js$/.test(name) && read(`assets/${name}`).includes(wasm));
  assert.ok(worker && !read(`assets/${worker}`).includes(KERNELS));
  assert.ok(read('licenses/poopeyasr/NOTICE.txt').includes('TangWong modified the CPU loader'));
});

test('RNNoise ships on demand with both local WebAssembly variants, its worklet and notices', async () => {
  const assets = fs.readdirSync(path.join(dist, 'assets'));
  const wasm = assets.filter((file) => /^rnnoise(?:_simd)?-[\w-]+\.wasm$/.test(file));
  assert.equal(wasm.length, 2);
  const worklet = assets.find(
    (file) =>
      file.endsWith('.js') &&
      read(`assets/${file}`).includes('tw-rnnoise') &&
      read(`assets/${file}`).includes('registerProcessor'),
  );
  assert.ok(worklet);
  for (const file of [...wasm, worklet]) {
    assert.ok(!read('index.html').includes(file) && !read('sw.js').includes(file));
  }
  assert.ok(read('licenses/rnnoise/NOTICE.txt').includes('BSD 3-Clause'));
  assert.ok(read('licenses/rnnoise/MIT.txt').includes('MIT License'));
  const entry = createRequire(import.meta.url);
  for (const variant of ['rnnoise', 'rnnoise_simd']) {
    const file = wasm.find((name) => name.startsWith(`${variant}-`));
    assert.ok(file);
    const binary = read(`assets/${file}`);
    assert.deepEqual(binary, fs.readFileSync(entry.resolve(`@sapphi-red/web-noise-suppressor/${variant}.wasm`)));
    await verifyNoise(read(`assets/${worklet}`).toString(), Uint8Array.from(binary).buffer);
  }
});

test('the public client ships no source maps or source map references', () => {
  const files = fs.readdirSync(dist, { recursive: true });
  assert.deepEqual(
    files.filter((f) => f.endsWith('.map')),
    [],
  );
  for (const file of files.filter((f) => /\.(?:js|css)$/.test(f))) {
    assert.doesNotMatch(read(file).toString(), /[#@]\s*sourceMappingURL=/, file);
  }
  assert.ok(read('.assetsignore').toString().split(/\r?\n/).includes('**/*.map'));
});

test('the viewport keeps safe area support and leaves keyboard resizing to the visual viewport', () => {
  const html = read('index.html').toString();
  const viewport = html.match(/<meta name="viewport" content="([^"]+)"/)?.[1];
  assert.ok(viewport);
  assert.match(viewport, /width=device-width/);
  assert.match(viewport, /viewport-fit=cover/);
  assert.doesNotMatch(viewport, /interactive-widget/, 'WebKit reports unsupported viewport keys as console errors');
});

test('the public landing ships the garden, house and five feature scenes at native pixel sizes', () => {
  assert.deepEqual(pngSize(read('icons/welcome-garden.png')), [800, 220]);
  assert.deepEqual(pngSize(read('icons/welcome-night.png')), [800, 220]);
  assert.deepEqual(pngSize(read('icons/welcome-house.png')), [22, 22]);
  for (const card of ['chat', 'work', 'play', 'decor', 'ai']) {
    assert.deepEqual(pngSize(read(`icons/welcome-${card}.png`)), [96, 48]);
  }
});

test('the signed-in lobby ships transparent house and invitation sprites', () => {
  for (const name of ['owner', 'member', 'invite']) {
    const { w, h, px } = decodePng(read(`icons/lobby-${name}.png`));
    assert.deepEqual([w, h], [48, 40]);
    assert.equal(px[3], 0);
    assert.equal(px[4 * (20 * w + 24) + 3], 255);
  }
});

test('manifest meets Chrome installability requirements', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  assert.ok(m.name && m.short_name);
  assert.equal(m.display, 'standalone');
  assert.ok(m.start_url.startsWith('/'));
  const sizes = new Set(m.icons.map((i) => i.sizes));
  assert.ok(sizes.has('192x192') && sizes.has('512x512'));
  assert.ok(m.icons.some((i) => i.purpose === 'maskable'));
  for (const icon of m.icons) {
    const [w, h] = pngSize(read(icon.src.slice(1)));
    assert.equal(`${w}x${h}`, icon.sizes);
  }
});

test('index links the manifest, loads the app bundle that registers the service worker', () => {
  const html = read('index.html').toString();
  assert.match(html, /^<!doctype html>/);
  assert.match(html, /<link rel="manifest" href="\/manifest.webmanifest">/);
  assert.match(html, /<title>ตั้งวง<\/title>/);
  assert.match(html, /<script type="module" crossorigin src="\/assets\/index-[\w-]+\.js"><\/script>/);
  const js = html.match(/src="\/assets\/(index-[\w-]+\.js)"/)[1];
  const bundle = read(`assets/${js}`).toString();
  assert.match(bundle, /serviceWorker/);
  assert.match(bundle, /beforeinstallprompt/);
  assert.doesNotMatch(html, /<script>(?!<\/script>)/, 'no inline scripts (CSP script-src self)');
});

test('service worker is versioned, caches the shell and never caches the API', () => {
  const sw = read('sw.js').toString();
  const { build } = JSON.parse(read('build.json').toString());
  assert.ok(Number.isSafeInteger(build) && build >= 1e12);
  assert.ok(sw.includes(`const VERSION = '${build}'`));
  assert.ok(!sw.includes('/build.json'));
  assert.match(read('_headers').toString(), /\/build\.json\s+Cache-Control: no-store/);
  assert.match(read('_headers').toString(), /\/assets\/\*\s+Cache-Control: public, no-cache/);
  assert.ok(sw.includes('"/startup.js"') && read('startup.js').length > 0);
  assert.ok(read('index.html').includes('src="/startup.js"'));
  assert.doesNotMatch(sw, /__BUILD_VERSION__/);
  assert.match(sw, /startsWith\('\/api\/'\)/);
  for (const f of ['/offline', '/icons/icon-192.png', '/manifest.webmanifest']) assert.ok(sw.includes(`"${f}"`));
  const html = read('index.html').toString();
  const js = html.match(/src="\/(assets\/index-[\w-]+\.js)"/)[1];
  const numbers =
    read(js)
      .toString()
      .match(/\b(?:0x[\da-f]+|\d+(?:\.\d+)?(?:e\+?\d+)?)\b/gi) ?? [];
  // The minifier can shorten a millisecond timestamp to hex or scientific notation.
  assert.ok(
    numbers.some((id) => Number(id) === build),
    'the running app must compare the same release token',
  );
  const entry = [...html.matchAll(/\/assets\/[\w.-]+\.(?:js|css)/g)].map(([url]) => url);
  for (const url of entry) assert.ok(sw.includes(JSON.stringify(url)), url);
  const house = fs.readdirSync(path.join(dist, 'assets')).find((f) => /^House-[\w-]+\.js$/.test(f));
  assert.ok(house, 'house code must remain a lazy chunk');
  assert.ok(!html.includes(house) && !sw.includes(house), 'do not fetch the house during onboarding');
  assert.match(sw, /"\/assets\/index-[\w-]+\.js"/, 'precaches the hashed bundle');
  const offline = read('offline.html').toString();
  assert.ok(offline.includes('ออฟไลน์'));
  // the policy below blocks inline handlers, so a button that has one does nothing
  for (const page of [html, offline]) assert.doesNotMatch(page, /<[^>]+\son\w+\s*=|javascript:/i);
  assert.match(offline, /<a href="">ลองใหม่<\/a>/);
  pngSize(read('icons/apple-touch-icon.png'));
  const headers = read('_headers').toString();
  // our own scripts only, plus Google Analytics gtag.js (loaded only when the Worker has a Measurement ID, ADR 0029; its
  // folder only, because the same host also serves everybody's Tag Manager containers, which are scripts of their own),
  // Cloudflare Web Analytics (cookieless; the zone injects it, with SRI) and the YouTube IFrame Player API that only a
  // house music listener loads
  assert.match(
    headers,
    /Content-Security-Policy: default-src 'self'; script-src 'self' https:\/\/www\.googletagmanager\.com\/gtag\/ https:\/\/static\.cloudflareinsights\.com https:\/\/www\.youtube\.com\/iframe_api https:\/\/www\.youtube\.com\/s\/player\/ 'wasm-unsafe-eval';/,
  );
  // WebAssembly SIMD is the CPU fallback. No blob scripts or JavaScript eval for microphone capture.
  assert.doesNotMatch(headers, /script-src[^;]*(?:blob:|'unsafe-eval')/);
  // The model folder is the only speech-specific network exception.
  // Analytics hits only to Google's documented hosts for GA4 without ads features: no doubleclick or ad syndication
  assert.match(
    headers,
    /connect-src 'self' https:\/\/cloudflareinsights\.com https:\/\/www\.googletagmanager\.com https:\/\/\*\.google-analytics\.com https:\/\/\*\.google\.com https:\/\/weights\.paxalabs\.com\/paxa-poopeyasr-50m\/;/,
  );
  assert.doesNotMatch(headers, /doubleclick|googlesyndication|googleadservices/);
  // the player is embedded from the cookieless host only (lib/music.ts `host`)
  assert.match(
    headers,
    /frame-src https:\/\/www\.youtube-nocookie\.com https:\/\/docs\.google\.com https:\/\/miro\.com\/app\/live-embed\/;/,
  );
  assert.match(headers, /autoplay=\(self "https:\/\/www\.youtube-nocookie\.com"\)/);
  assert.doesNotMatch(
    headers,
    /unsafe-inline'[^;]*;[^\n]*script-src|script-src[^;]*unsafe-inline/,
    'no inline scripts allowed',
  );
  assert.match(headers, /frame-ancestors 'none'/);
});

test("opening a house link asks for the house's files side by side, but only where someone has been in a house", () => {
  const page = read('index.html')
    .toString()
    .match(/src="(\/assets\/index-[\w-]+\.js)"/)[1];
  /** What startup.js asks for on a page, before and after the page's own script has run. */
  const visit = ({ path: pathname, device = 'a-device', entry = page, ran = false }) => {
    const links = [];
    let run;
    vm.runInNewContext(read('startup.js').toString(), {
      addEventListener: () => undefined,
      location: { pathname },
      localStorage: { getItem: (key) => (key === 'tw-device' ? device : null) },
      document: {
        querySelector: (css) => {
          if (css === '#root:not(:empty)') return ran ? {} : null;
          return css === `script[src="${entry}"]` ? { addEventListener: (_, ask) => (run = ask) } : null;
        },
        createElement: () => ({}),
        head: { append: (link) => links.push(link) },
      },
    });
    const early = links.length;
    run?.();
    return { early, links };
  };
  const { early, links } = visit({ path: '/h/abcdefghij' });
  assert.equal(early, 0, "the page's own code comes first");
  const names = () => links.map(({ href, as }) => `${as} ${href.replace(/-[\w-]{8}\./, '.')}`);
  const code = [
    'fetch /assets/decor.json',
    'style /assets/House.css',
    'script /assets/rolldown-runtime.js',
    'script /assets/House.js',
  ];
  assert.deepEqual(names(), code);
  links.at(-1).onload();
  assert.deepEqual(names(), [...code, 'image /decor/limezu-16.png'], 'the picture waits for the code');
  for (const link of links) {
    assert.ok(read(link.href).length > 0, link.href);
    assert.deepEqual([link.rel, link.fetchPriority], ['preload', 'low']);
    // a mode other than the one the page uses later would fetch the file twice
    assert.equal(link.crossOrigin, link.as === 'image' ? undefined : 'anonymous');
  }
  // every script the house imports, so none is found only after the house has arrived
  const house = read(links[3].href).toString();
  for (const [, file] of house.matchAll(/(?:from|import)\s*"\.\/([\w-]+\.js)"/g))
    assert.ok(page.endsWith(file) || links.some((link) => link.href === `/assets/${file}`), file);
  assert.equal(visit({ path: '/h/abcdefghij/', ran: true }).early, 4, 'at once when the page was faster');
  const nothing = (page, why) => assert.equal(visit(page).links.length, 0, why);
  nothing({ path: '/' }, 'not on the home page');
  nothing({ path: '/privacy' });
  nothing({ path: '/h/abcdefghij', device: null }, 'not during onboarding');
  nothing({ path: '/h/abcdefghij', entry: '/assets/index-newer.js' }, 'not for another release');
  nothing({ path: '/h/abcdefghij', entry: '/assets/index-newer.js', ran: true });
});

test('the build holds no LimeZu sheets as bought, and the deploy would skip them anyway', () => {
  const ignore = read('.assetsignore').toString().split(/\r?\n/);
  for (const dir of ['_pilot', 'chars/farm']) {
    assert.equal(fs.existsSync(path.join(dist, dir)), false, `dist/${dir} must not exist (vite.config.ts)`);
    assert.ok(ignore.includes(dir), `.assetsignore must list ${dir}`);
  }
});

test('public updates load on demand and use fresh same-origin data outside the PWA shell', () => {
  const html = read('index.html').toString();
  const sw = read('sw.js').toString();
  const chunks = fs.readdirSync(path.join(dist, 'assets')).filter((f) => /^Updates-[\w-]+\.(?:js|css)$/.test(f));
  assert.ok(chunks.some((f) => f.endsWith('.js')));
  for (const name of [...chunks, '/updates.json', '/updates/']) {
    assert.ok(!html.includes(name) && !sw.includes(name), `no eager load for ${name}`);
  }
  assert.match(read('_headers').toString(), /\/updates\.json\s+Cache-Control: no-store/);
  const all = JSON.parse(read('updates.json').toString());
  assert.deepEqual(all, JSON.parse(read('../public/updates.json').toString()));
  // the page reads the same entries in files of a few days each (scripts/updates-pages.mjs)
  const files = fs.readdirSync(path.join(dist, 'updates')).filter((f) => f !== 'latest.json' && f !== 'guide.json');
  const inFiles = files.flatMap((f) => JSON.parse(read(`updates/${f}`).toString()));
  const ids = (notes) => notes.map((note) => note.id).sort();
  assert.deepEqual(ids(inFiles), ids(all));
  const { days, notes } = JSON.parse(read('updates/latest.json').toString());
  assert.equal(new Set(days.map((day) => day.at(-1))).size, files.length);
  assert.ok(notes.length >= 40 && days.length === new Set(all.map((note) => note.day)).size);
});

test('the full reaction catalog ships as a versioned, size-limited asset on demand', () => {
  const assets = fs.readdirSync(path.join(dist, 'assets'));
  const names = assets.filter((name) => /^emoji-catalog-[\w-]+\.json$/.test(name));
  assert.equal(names.length, 1);
  const url = `/assets/${names[0]}`;
  const bytes = read(url);
  assert.deepEqual(JSON.parse(bytes), JSON.parse(read('../src/ui/emoji-catalog.json')));
  assert.ok(gzipSync(bytes).length <= 6 * 1024);
  assert.ok(!read('index.html').includes(url) && !read('sw.js').includes(url));
  const scripts = assets.filter((name) => name.endsWith('.js')).map((name) => read(`assets/${name}`));
  assert.ok(scripts.some((script) => script.includes(url)));
  assert.ok(!scripts.some((script) => script.includes('pray thanks please wai')));
});

test('browser Rust assets stay lazy, bounded and separate from the Worker and from each other', () => {
  const shell = read('index.html').toString() + read('sw.js').toString();
  const assets = fs.readdirSync(path.join(dist, 'assets'));
  for (const [name, allowed, limit] of [
    ['world', /^(buffer_ptr$|layout_|world_)/, 48],
    ['audio', /^audio_/, 40],
    ['hint', /^(buffer_ptr|dummy_hint)$/, 48],
    ['agenda', /^(buffer_ptr|agenda_columns|cal_dates)$/, 28],
  ]) {
    const files = assets.filter((f) => f.startsWith(`${name}-`) && f.endsWith('.wasm'));
    assert.equal(files.length, 1);
    const file = files[0];
    assert.ok(!shell.includes(file));
    const binary = read(`assets/${file}`);
    assert.ok(binary.length <= limit * 1024, `${name} Wasm: ${binary.length} bytes`);
    assert.deepEqual(binary, read(`../src/lib/generated/${name}.wasm`));
    const mod = new WebAssembly.Module(binary);
    assert.equal(WebAssembly.Module.imports(mod).length, 0);
    const methods = WebAssembly.Module.exports(mod)
      .filter((x) => x.kind === 'function')
      .map((x) => x.name);
    const needed = { world: 'world_grid', audio: 'audio_resample', hint: 'dummy_hint', agenda: 'cal_dates' }[name];
    assert.ok(methods.includes(needed));
    for (const method of methods) assert.match(method, allowed);
  }
  const worklet = assets.find((f) => /^speech-mic-[\w-]+\.js$/.test(f));
  assert.ok(worklet && read(`assets/${worklet}`).length < 4096, 'keep Preact out of the audio thread');
});
