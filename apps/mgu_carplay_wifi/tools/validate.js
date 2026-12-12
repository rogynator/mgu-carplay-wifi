'use strict';

var fs = require('fs');
var path = require('path');
var assert = require('assert');

var ROOT = path.resolve(__dirname, '..', '..', '..');

function readJson(rel) {
    return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
}

function assertExists(rel) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), 'Missing required file: ' + rel);
}

function assertLF(rel) {
    var buf = fs.readFileSync(path.join(ROOT, rel));
    assert.strictEqual(buf.indexOf('\r\n'), -1, 'CRLF found in ' + rel + ' (must be LF)');
}

function checkNode8Syntax(rel) {
    var src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    var forbidden = [
        { name: 'optional chaining (?.)', re: /\?\./ },
        { name: 'nullish coalescing (??)', re: /\?\?/ },
        { name: 'optional catch binding (catch {)', re: /\bcatch\s*\{/ },
        { name: 'fs.promises', re: /\bfs\.promises\b/ },
        { name: 'Object.fromEntries', re: /\bObject\.fromEntries\b/ },
        { name: '.replaceAll(', re: /\.replaceAll\s*\(/ },
        { name: '.flat(', re: /\.flat\s*\(/ },
        { name: 'mkdirSync recursive', re: /mkdirSync\s*\([^)]*recursive/ }
    ];
    forbidden.forEach(function (f) {
        assert.ok(!f.re.test(src), rel + ' uses forbidden post-Node-8 syntax: ' + f.name);
    });
}

function validate() {
    // 1. Root mgu-repo.json
    var repo = readJson('mgu-repo.json');
    assert.strictEqual(repo.schema, 1, 'mgu-repo.json schema must be 1');
    assert.ok(Array.isArray(repo.components) && repo.components.length === 2, 'mgu-repo.json must list 2 components');

    // 2. Tool component.json
    var comp = readJson('native/carplay-wifi-daemon/component.json');
    assert.strictEqual(comp.id, 'carplay-wifi-daemon');
    assert.strictEqual(comp.kind, 'tool');
    assert.strictEqual(comp.build, undefined, 'Tool in repo tree must NOT have build key');
    comp.files.forEach(function (f) {
        assertExists('native/carplay-wifi-daemon/' + f.from);
    });
    comp.units.forEach(function (u) {
        assertExists('native/carplay-wifi-daemon/' + u.from);
    });

    // 3. App mgu-app.json & package.json
    var appManifest = readJson('apps/mgu_carplay_wifi/mgu-app.json');
    assert.strictEqual(appManifest.schema, 1);
    assert.strictEqual(appManifest.id, 'mgu_carplay_wifi');
    appManifest.modules.forEach(function (m) {
        assertExists('apps/mgu_carplay_wifi/' + m);
    });

    var pkg = readJson('apps/mgu_carplay_wifi/package/package.json');
    assert.strictEqual(pkg.name, 'mgu_carplay_wifi');
    assert.strictEqual(pkg.version, appManifest.version, 'package.json version must match mgu-app.json');
    assert.ok(Array.isArray(pkg.mguHmi) && pkg.mguHmi.indexOf('ID7') >= 0 && pkg.mguHmi.indexOf('ID8') >= 0);
    assert.ok(Array.isArray(pkg.files) && pkg.files.indexOf('javascript') >= 0, 'package.json files[] must include javascript');
    assert.ok(pkg.oapAppSettings && pkg.oapAppSettings.memoryThresholdKB >= 131072, 'memoryThresholdKB must be >= 131072');

    var manifest = readJson('apps/mgu_carplay_wifi/package/manifest.json');
    [
        'de.bmw.infotainment.telematic.provisioning.Provisioning',
        'de.bmw.infotainment.vehicle.Vehicle',
        'de.bmw.infrastructure.EnvironmentalInformation',
        'de.bmw.infotainment.certification.Certification',
        'de.bmw.infotainment.telematic.oapcontroller.OAPController'
    ].forEach(function (iface) {
        assert.ok(manifest.proxies && manifest.proxies[iface], 'manifest.json missing required proxy ' + iface);
    });

    var appSrc = fs.readFileSync(path.join(ROOT, 'apps/mgu_carplay_wifi/src/app.js'), 'utf8');
    assert.ok(appSrc.indexOf('class CarPlayWifiApp extends OnlineApp') >= 0, 'app.js must use class CarPlayWifiApp extends OnlineApp');
    appManifest.modules.forEach(function (m) {
        var modSrc = fs.readFileSync(path.join(ROOT, 'apps/mgu_carplay_wifi/' + m), 'utf8');
        assert.strictEqual(/joynr/i.test(modSrc), false, m + ' must not mention joynr (breaks fastStart)');
    });

    // 4. Zero BMW SDK files
    assert.ok(!fs.existsSync(path.join(ROOT, 'apps/mgu_carplay_wifi/package/node_modules/oap-sdk')), 'Must not ship oap-sdk');
    assert.ok(!fs.existsSync(path.join(ROOT, 'apps/mgu_carplay_wifi/package/javascript/app.js')), 'Must not ship built app.js');

    // 5. RHMI ID7 & ID8 consistency
    ['ID7', 'ID8'].forEach(function (hmi) {
        var ui = readJson('apps/mgu_carplay_wifi/package/rhmiData/uiDescriptions/' + hmi + '/uiDescription.json');
        var xml = fs.readFileSync(path.join(ROOT, 'apps/mgu_carplay_wifi/package/rhmiData/uiDescriptions/' + hmi + '/application.xml'), 'utf8');
        var usedIds = {};
        Object.keys(ui.containers).forEach(function (cid) {
            assert.ok(!usedIds[cid], hmi + ' duplicate container id ' + cid);
            usedIds[cid] = true;
            assert.ok(xml.indexOf('container id="' + cid + '"') >= 0, hmi + ' xml missing container ' + cid);
            var comps = ui.containers[cid].components;
            Object.keys(comps).forEach(function (compId) {
                assert.ok(!usedIds[compId], hmi + ' duplicate component id ' + compId);
                usedIds[compId] = true;
                assert.ok(xml.indexOf('component id="' + compId + '"') >= 0, hmi + ' xml missing component ' + compId);
            });
        });
    });

    // 6. Text bundles & icon
    assertExists('apps/mgu_carplay_wifi/package/rhmiData/variantGroups/Common/images/cpwifi_icon.png');
    ['en_GB.json', 'en_US.json', 'ru_RU.json'].forEach(function (t) {
        assertExists('apps/mgu_carplay_wifi/package/rhmiData/variantGroups/Common/texts/' + t);
    });

    // 7. LF line endings on shell & systemd files
    assertLF('native/carplay-wifi-daemon/carplay-wifi-daemon');
    assertLF('native/carplay-wifi-daemon/systemd/carplay-wifi-daemon.service');

    // 8. Node 8 syntax audit on all runtime JS files
    [
        'native/carplay-wifi-daemon/channels.js',
        'native/carplay-wifi-daemon/config.js',
        'native/carplay-wifi-daemon/wifi_inspect.js',
        'native/carplay-wifi-daemon/wifi_apply.js',
        'native/carplay-wifi-daemon/diag.js',
        'native/carplay-wifi-daemon/daemon.js',
        'apps/mgu_carplay_wifi/src/client.js',
        'apps/mgu_carplay_wifi/src/i18n.js',
        'apps/mgu_carplay_wifi/src/view.js',
        'apps/mgu_carplay_wifi/src/app.js'
    ].forEach(checkNode8Syntax);

    console.log('validate: all checks PASSED');
}

if (require.main === module) {
    validate();
}

module.exports = { validate: validate };
