const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = process.cwd();

test('wordpress plugin bootstrap file exists', () => {
  const pluginPath = path.join(root, 'mq-wordpress-dam.php');
  assert.equal(fs.existsSync(pluginPath), true);
});

test('admin modal keeps primary navigation inside the top header row', () => {
  const adminTemplatePath = path.join(root, 'includes/class-mq-wordpress-dam-admin.php');
  assert.equal(fs.existsSync(adminTemplatePath), true);

  const template = fs.readFileSync(adminTemplatePath, 'utf8');

  assert.match(
    template,
    /<div class="mq-dam-header">[\s\S]*<div class="mq-dam-app-title">[\s\S]*<div class="mq-dam-tab-bar mq-dam-header-nav">[\s\S]*data-tab="files"[\s\S]*data-tab="folders"[\s\S]*data-tab="collections"/
  );
  assert.doesNotMatch(template, /<\/div>\s*<div class="mq-dam-tab-bar">\s*<button class="mq-dam-tab active" data-tab="files"/);
});

test('admin helper module exposes expected functions', async () => {
  const modulePath = path.join(root, 'assets/js/mq-modal-helpers.js');
  assert.equal(fs.existsSync(modulePath), true);

  const helpers = require(modulePath);

  assert.equal(typeof helpers.normalizeDomain, 'function');
  assert.equal(typeof helpers.buildApiUrl, 'function');
  assert.equal(typeof helpers.formatAttachmentForWpMedia, 'function');
  assert.equal(typeof helpers.detectCurrentPostId, 'function');
  assert.equal(typeof helpers.buildEditorInsertPlan, 'function');
  assert.equal(typeof helpers.filterFilesByExtension, 'function');
  assert.equal(typeof helpers.sortFilesClientSide, 'function');
});

test('normalizeDomain trims and normalizes host values', async () => {
  const modulePath = path.join(root, 'assets/js/mq-modal-helpers.js');
  assert.equal(fs.existsSync(modulePath), true);

  const { normalizeDomain } = require(modulePath);

  assert.equal(normalizeDomain(' https://dev.mediaquad.ru/ '), 'https://dev.mediaquad.ru');
  assert.equal(normalizeDomain('dev.mediaquad.ru'), 'https://dev.mediaquad.ru');
});

test('formatAttachmentForWpMedia maps REST attachment payload to wp.media shape', async () => {
  const modulePath = path.join(root, 'assets/js/mq-modal-helpers.js');
  assert.equal(fs.existsSync(modulePath), true);

  const { formatAttachmentForWpMedia } = require(modulePath);
  const payload = formatAttachmentForWpMedia({
    id: 42,
    title: 'Hero image',
    filename: 'hero.jpg',
    url: 'https://example.com/wp-content/uploads/hero.jpg',
    mime: 'image/jpeg',
    type: 'image',
    subtype: 'jpeg',
    sizes: {
      full: {
        url: 'https://example.com/wp-content/uploads/hero.jpg',
        width: 1200,
        height: 800,
        orientation: 'landscape',
      },
    },
  });

  assert.equal(payload.id, 42);
  assert.equal(payload.url, 'https://example.com/wp-content/uploads/hero.jpg');
  assert.equal(payload.type, 'image');
  assert.equal(payload.subtype, 'jpeg');
  assert.equal(payload.sizes.full.width, 1200);
});

test('createFileMarkup creates wordpress-compatible image markup', async () => {
  const modulePath = path.join(root, 'assets/js/mq-modal-helpers.js');
  const { createFileMarkup } = require(modulePath);

  const markup = createFileMarkup({
    id: 7046,
    title: 'shirt_blue.jpg',
    url: 'https://mediaquad.ru/wp-content/uploads/2026/04/shirt_blue.jpg',
    type: 'image',
  });

  assert.match(markup, /wp-block-image/);
  assert.match(markup, /wp-image-7046/);
  assert.match(markup, /shirt_blue\.jpg/);
});

test('extractItemsFromPayload reads MQ-style list payloads', async () => {
  const modulePath = path.join(root, 'assets/js/mq-modal-helpers.js');
  assert.equal(fs.existsSync(modulePath), true);

  const { extractItemsFromPayload } = require(modulePath);
  const items = extractItemsFromPayload({
    result: [
      { id: 1, name: 'one.jpg' },
      { id: 2, name: 'two.jpg' },
    ],
  });

  assert.equal(Array.isArray(items), true);
  assert.equal(items.length, 2);
  assert.equal(items[0].name, 'one.jpg');
});

test('detectCurrentPostId reads post id from wordpress editor URLs', async () => {
  const modulePath = path.join(root, 'assets/js/mq-modal-helpers.js');
  const { detectCurrentPostId } = require(modulePath);

  assert.equal(detectCurrentPostId('https://mediaquad.ru/wp-admin/post.php?post=6913&action=edit'), 6913);
  assert.equal(detectCurrentPostId('https://mediaquad.ru/wp-admin/post-new.php'), 0);
  assert.equal(detectCurrentPostId(''), 0);
});

test('buildEditorInsertPlan creates a full-size image block plan', async () => {
  const modulePath = path.join(root, 'assets/js/mq-modal-helpers.js');
  const { buildEditorInsertPlan } = require(modulePath);

  const plan = buildEditorInsertPlan({
    id: 7046,
    title: 'shirt_blue.jpg',
    filename: 'shirt_blue.jpg',
    url: 'https://mediaquad.ru/wp-content/uploads/2026/04/shirt_blue.jpg',
    mime: 'image/jpeg',
    type: 'image',
    subtype: 'jpeg',
  });

  assert.equal(plan.blockName, 'core/image');
  assert.equal(plan.attributes.id, 7046);
  assert.equal(plan.attributes.url, 'https://mediaquad.ru/wp-content/uploads/2026/04/shirt_blue.jpg');
  assert.equal(plan.attributes.sizeSlug, 'full');
});

test('filterFilesByExtension keeps only matching image extensions', async () => {
  const modulePath = path.join(root, 'assets/js/mq-modal-helpers.js');
  const { filterFilesByExtension } = require(modulePath);

  const items = [
    { id: 1, name: 'a.jpg', ext: 'jpg' },
    { id: 2, name: 'b.png', ext: 'png' },
    { id: 3, name: 'c.gif', ext: 'gif' },
  ];

  assert.deepEqual(filterFilesByExtension(items, 'png').map((item) => item.id), [2]);
  assert.equal(filterFilesByExtension(items, 'all').length, 3);
});

test('figma ui utils normalize arbitrary file extensions without image-only whitelist', async () => {
  const modulePath = path.join(root, 'assets/js/mq-figma-ui-utils.js');
  assert.equal(fs.existsSync(modulePath), true);

  const uiUtils = require(modulePath);

  assert.deepEqual(
    uiUtils.extractExtensionsArray({
      data: {
        image: ['webp', 'jpg'],
        document: ['pdf', 'pptx'],
        vector: ['svg'],
      },
    }),
    ['webp', 'jpg', 'pdf', 'pptx', 'svg']
  );
  assert.deepEqual(uiUtils.normalizeExtensions(['svg', 'webp', 'jpeg', 'pdf', 'docx', 'SVG']), ['docx', 'jpeg', 'pdf', 'svg', 'webp']);
  assert.equal(uiUtils.buildExtLabel('svg'), 'SVG');
  assert.equal(uiUtils.buildExtLabel('webp'), 'WEBP');
  assert.equal(uiUtils.fileExtension({ mime: 'application/pdf' }), 'pdf');
  assert.equal(uiUtils.fileExtension({ mime: 'image/svg+xml' }), 'svg');
});

test('sortFilesClientSide sorts by name and size', async () => {
  const modulePath = path.join(root, 'assets/js/mq-modal-helpers.js');
  const { sortFilesClientSide } = require(modulePath);

  const items = [
    { id: 1, name: 'b.jpg', filesize: 300 },
    { id: 2, name: 'a.jpg', filesize: 100 },
    { id: 3, name: 'c.jpg', filesize: 200 },
  ];

  assert.deepEqual(sortFilesClientSide(items, 'name').map((item) => item.id), [2, 1, 3]);
  assert.deepEqual(sortFilesClientSide(items, '-size').map((item) => item.id), [1, 3, 2]);
});
