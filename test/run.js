'use strict';

var cp = require('child_process');
var path = require('path');

var ROOT = path.resolve(__dirname, '..');
var SCRIPTS = [
    'apps/mgu_carplay_wifi/tools/validate.js',
    'test/test_channels.js',
    'test/test_inspect.js',
    'test/test_apply.js',
    'test/test_daemon_ipc.js',
    'test/test_view_rhmi.js'
];

var i;
for (i = 0; i < SCRIPTS.length; i += 1) {
    var script = path.join(ROOT, SCRIPTS[i]);
    var res = cp.spawnSync(process.execPath, [script], { stdio: 'inherit' });
    if (res.status !== 0) {
        process.exit(res.status || 1);
    }
}

console.log('\nALL TESTS PASSED (' + SCRIPTS.length + '/' + SCRIPTS.length + ')');
