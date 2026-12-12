'use strict';

var cp = require('child_process');
var path = require('path');

var ROOT = path.resolve(__dirname, '..');
var RUNS = [
    { script: 'apps/mgu_carplay_wifi/tools/validate.js' },
    { script: 'test/test_channels.js' },
    { script: 'test/test_inspect.js' },
    { script: 'test/test_apply.js' },
    { script: 'test/test_daemon_ipc.js' },
    { script: 'test/test_view_rhmi.js' },
    { script: 'test/test_app_e2e.js', env: { CPW_HMI: 'ID7' } },
    { script: 'test/test_app_e2e.js', env: { CPW_HMI: 'ID8' } },
    { script: 'test/test_oap_link.js' }
];

var i;
for (i = 0; i < RUNS.length; i += 1) {
    var item = RUNS[i];
    var script = path.join(ROOT, item.script);
    var env = Object.assign({}, process.env, item.env || {});
    var res = cp.spawnSync(process.execPath, [script], { stdio: 'inherit', env: env });
    if (res.status !== 0) {
        process.exit(res.status || 1);
    }
}

console.log('\nALL TESTS PASSED (' + RUNS.length + '/' + RUNS.length + ')');
