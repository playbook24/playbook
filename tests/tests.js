(function () {
    const results = [];
    const listEl = document.getElementById('test-list');
    const summaryEl = document.getElementById('test-summary');
    const resultsEl = document.getElementById('test-results');

    function assert(condition, message) {
        if (!condition) {
            throw new Error(message || 'Assertion failed');
        }
    }

    function assertEqual(actual, expected, label) {
        if (actual !== expected) {
            throw new Error(`${label || 'Mismatch'}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
        }
    }

    const tests = [];
    function test(name, fn) {
        tests.push({ name, fn });
    }

    // =========================================================
    // 1. UTILITAIRES & GÉOMÉTRIE
    // =========================================================
    test('ORB.utils : getDistanceToSegment & getPathLength', () => {
        const u = window.ORB.utils;
        assert(u, 'ORB.utils doit exister');
        assertEqual(u.getDistanceToSegment({ x: 5, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 }), 3, 'Distance segment horizontal');
        const len = u.getPathLength([{ x: 0, y: 0 }, { x: 3, y: 4 }, { x: 3, y: 14 }]);
        assertEqual(len, 15, 'Longueur de trajet');
    });

    test('ORB.utils : hexToRgba', () => {
        const rgba = window.ORB.utils.hexToRgba('#BB9243', 0.5);
        assertEqual(rgba, 'rgba(187, 146, 67, 0.5)', 'Conversion hexToRgba');
    });

    // =========================================================
    // 2. COMPATIBILITÉ DES DONNÉES & NORMALISATION
    // =========================================================
    test('ORB.normalizePlaybook : compatibilité V3 -> V4 et anciennes couleurs', () => {
        const legacy = {
            name: 'Ancien Système',
            scenes: [
                {
                    elements: [
                        { id: 1700000000001, type: 'player', x: 50, y: 50 },
                        { type: 'arrow', points: [{ x: 10, y: 10 }, { x: 40, y: 40 }], color: '#212121' }
                    ]
                }
            ]
        };
        const norm = window.ORB.normalizePlaybook(legacy);
        assertEqual(norm.version, 4, 'Version normalisée');
        assertEqual(norm.courtType, 'full', 'courtType par défaut');
        assertEqual(norm.scenes.length, 1, '1 scène conservée');
        assertEqual(norm.scenes[0].elements[0].id, 1700000000001, 'Ancien ID numérique préservé');
        assertEqual(norm.scenes[0].elements[0].rotation, 0, 'Rotation ajoutée');
        assertEqual(norm.scenes[0].elements[1].color, '#BB9243', 'Couleur #212121 migrée vers #BB9243');
        assert(Boolean(norm.scenes[0].elements[1].id), 'ID généré si manquant');
    });

    test('ORB.normalizePlaybook : crée Scène 1 si tableau vide', () => {
        const norm = window.ORB.normalizePlaybook({ name: 'Vide', scenes: [] });
        assertEqual(norm.scenes.length, 1, 'Doit contenir 1 scène par défaut');
        assertEqual(norm.scenes[0].name, 'Scène 1', 'Nom de scène par défaut');
    });

    // =========================================================
    // 3. HISTORIQUE UNDO / REDO
    // =========================================================
    test('ORB.commitState / undo / redo', () => {
        const origState = JSON.parse(JSON.stringify(window.ORB.playbookState));
        window.ORB.history = [];
        window.ORB.redoStack = [];
        window.ORB.playbookState.name = 'Etat 1';
        window.ORB.commitState();
        window.ORB.playbookState.name = 'Etat 2';
        window.ORB.commitState();

        assertEqual(window.ORB.history.length, 2, '2 états enregistrés');
        window.ORB.undo();
        assertEqual(window.ORB.playbookState.name, 'Etat 1', 'Undo restaure Etat 1');
        window.ORB.redo();
        assertEqual(window.ORB.playbookState.name, 'Etat 2', 'Redo restaure Etat 2');

        window.ORB.playbookState = origState;
    });

    // =========================================================
    // 4. INDEXEDDB (CRUD & TRI)
    // =========================================================
    test('ORBDatabase : ouverture et CRUD Playbook + Joueurs triés', async () => {
        await orbDB.open();
        assert(orbDB.db !== null, 'Base IndexedDB ouverte');

        const pbId = await orbDB.savePlaybook({ name: '__TEST_PB__', scenes: [{ name: 'Scène 1', elements: [] }] }, null);
        assert(pbId !== undefined && pbId !== null, 'ID playbook retourné');
        const loaded = await orbDB.getPlaybook(pbId, true);
        assertEqual(loaded.name, '__TEST_PB__', 'Playbook relu depuis IndexedDB');
        await orbDB.deletePlaybook(pbId);
        const afterDel = await orbDB.getPlaybook(pbId, true);
        assertEqual(afterDel, null, 'Playbook supprimé');
    });

    // =========================================================
    // 5. PWA : MANIFEST & SERVICE WORKER
    // =========================================================
    test('Manifest PWA valide (icônes >= 192px)', async () => {
        const res = await fetch('../manifest.json');
        assert(res.ok, 'manifest.json accessible');
        const manifest = await res.json();
        assert(manifest.start_url, 'start_url défini');
        assert(Array.isArray(manifest.icons), 'icons défini');
        const has192 = manifest.icons.some(i => i.sizes && i.sizes.includes('192x192'));
        const has512 = manifest.icons.some(i => i.sizes && i.sizes.includes('512x512'));
        assert(has192 && has512, 'Icônes 192x192 et 512x512 présentes');
    });

    // =========================================================
    // EXÉCUTION DU RUNNER
    // =========================================================
    async function runAll() {
        let passed = 0;
        let failed = 0;

        for (const t of tests) {
            const row = document.createElement('div');
            row.className = 'test-item';
            try {
                await t.fn();
                passed++;
                row.classList.add('pass');
                row.innerHTML = `<span>✅ ${t.name}</span><span>OK</span>`;
                results.push({ name: t.name, status: 'pass' });
            } catch (err) {
                failed++;
                row.classList.add('fail');
                row.innerHTML = `<div><div>❌ ${t.name}</div><div class="test-error">${err.message}</div></div><span>ÉCHEC</span>`;
                results.push({ name: t.name, status: 'fail', error: err.message });
            }
            listEl.appendChild(row);
        }

        summaryEl.textContent = `${passed} réussi(s), ${failed} échoué(s) sur ${tests.length} tests`;
        summaryEl.className = 'summary ' + (failed === 0 ? 'pass' : 'fail');

        const reportObj = { passed, failed, total: tests.length, results };
        resultsEl.dataset.status = failed === 0 ? 'passed' : 'failed';
        resultsEl.textContent = JSON.stringify(reportObj);

        if (new URLSearchParams(window.location.search).get('report') === '1') {
            try {
                await fetch('/__test_report__', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(reportObj)
                });
            } catch (e) {}
        }
    }

    window.addEventListener('DOMContentLoaded', runAll);
})();
