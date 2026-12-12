'use strict';

var assert = require('assert');
var fs = require('fs');
var https = require('https');
var os = require('os');
var path = require('path');
var zlib = require('zlib');

var ROOT = path.resolve(__dirname, '..');
var BASE_URL = 'https://raw.githubusercontent.com/robertnisipeanu/mgu-store/main/';

function fetchText(url) {
    return new Promise(function (resolve, reject) {
        https.get(url, function (res) {
            if (res.statusCode !== 200) {
                return reject(new Error('HTTP ' + res.statusCode + ' for ' + url));
            }
            var data = '';
            res.setEncoding('utf8');
            res.on('data', function (c) { data += c; });
            res.on('end', function () { resolve(data); });
        }).on('error', reject);
    });
}

function listTarEntries(tgzPath) {
    var buf = zlib.gunzipSync(fs.readFileSync(tgzPath));
    var names = [];
    var off = 0;
    while (off + 512 <= buf.length) {
        var h = buf.slice(off, off + 512);
        var allZero = true;
        var i;
        for (i = 0; i < 512; i += 1) {
            if (h[i] !== 0) {
                allZero = false;
                break;
            }
        }
        if (allZero) {
            break;
        }
        var name = h.slice(0, 100).toString('utf8').replace(/\0.*$/, '');
        var prefix = h.slice(345, 500).toString('utf8').replace(/\0.*$/, '');
        var fullName = prefix ? (prefix + '/' + name) : name;
        var sizeStr = h.slice(124, 136).toString('utf8').replace(/\0.*$/, '').trim();
        var size = parseInt(sizeStr, 8) || 0;
        names.push(fullName);
        off += 512 + Math.ceil(size / 512) * 512;
    }
    return names;
}

function run() {
    var tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cpw-link-'));
    var toolsDir = path.join(tmpDir, 'tools');
    var testDir = path.join(toolsDir, 'test');
    fs.mkdirSync(toolsDir);
    fs.mkdirSync(testDir);

    return Promise.all([
        fetchText(BASE_URL + 'tools/oap_pack.js'),
        fetchText(BASE_URL + 'tools/oap_link.js'),
        fetchText(BASE_URL + 'tools/test/synthetic_donor.js')
    ]).then(function (files) {
        fs.writeFileSync(path.join(toolsDir, 'oap_pack.js'), files[0], 'utf8');
        fs.writeFileSync(path.join(toolsDir, 'oap_link.js'), files[1], 'utf8');
        fs.writeFileSync(path.join(testDir, 'synthetic_donor.js'), files[2], 'utf8');

        var link = require(path.join(toolsDir, 'oap_link.js'));
        var donorMod = require(path.join(testDir, 'synthetic_donor.js'));

        var appDir = path.join(ROOT, 'apps', 'mgu_carplay_wifi');
        var appMeta = JSON.parse(fs.readFileSync(path.join(appDir, 'mgu-app.json'), 'utf8'));
        var donorFile = path.join(tmpDir, 'donor.tgz');
        var srcTgz = path.join(tmpDir, appMeta.id + '@' + appMeta.version + '.src.tgz');
        var outTgz = path.join(tmpDir, appMeta.id + '@' + appMeta.version + '.tgz');

        donorMod.tgz(donorFile, { main: 'javascript/entry.js' });
        var packed = link.packSource(appDir, srcTgz);
        assert.ok(packed.length > 0, 'packSource must pack files');

        var built = link.build(appDir, outTgz, { donors: [donorFile] });
        assert.ok(built.bytes > 0, 'link.build must produce bundle');

        // Also verify fastStart linking for both ID7 (24.10.2) and ID8 (50.24.2) shapes
        ['24.10.2', '50.24.2'].forEach(function (shape) {
            Object.assign(link.KNOWN_SDK, donorMod.fastKnown(null, shape === '50.24.2', shape));
            var fastDonor = path.join(tmpDir, 'fast-' + shape + '.tgz');
            var fastOut = path.join(tmpDir, 'fast-out-' + shape + '.tgz');
            donorMod.fastTgz(fastDonor, shape);
            var fastBuilt = link.build(appDir, fastOut, { donors: [fastDonor] });
            assert.ok(fastBuilt.fastStart && fastBuilt.fastStart.joynr === false, 'fastStart must strip joynr for ' + shape);
        });

        var entries = listTarEntries(outTgz);
        [
            'package.json',
            'javascript/app.js',
            'javascript/runner.js',
            'javascript/runnerConfig.json',
            'javascript/build.json',
            'manifest.json',
            'permissions.json',
            'rhmiData/application.json',
            'rhmiData/uiDescriptions/ID7/application.xml',
            'rhmiData/uiDescriptions/ID8/application.xml',
            'rhmiData/variantGroups/Common/images/cpwifi_icon.png',
            'rhmiData/variantGroups/Common/texts/ru_RU.json'
        ].forEach(function (reqFile) {
            assert.ok(entries.indexOf(reqFile) >= 0, 'Built OAP tgz missing ' + reqFile);
        });

        console.log('test_oap_link: PASSED (' + entries.length + ' entries in built OAP tgz)');
    }).catch(function (err) {
        if (err && (err.code === 'ENOTFOUND' || err.code === 'EAI_AGAIN' || err.code === 'ETIMEDOUT')) {
            console.log('test_oap_link: SKIPPED (offline: ' + err.code + ')');
            return;
        }
        throw err;
    });
}

run().catch(function (err) {
    console.error(err);
    process.exit(1);
});
