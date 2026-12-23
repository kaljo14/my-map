import { register } from 'node:module';
import assert from 'node:assert/strict';
import { test } from 'node:test';
register('./source-loader.mjs', import.meta.url);

test('counts scale to the interior and avoid holes and narrow strips', async () => {
    const { fitCount } = await import('../src/components/monitor/neighborhoodLabels.ts');
    const box = (a, b) => [[a,a], [a,b], [b,b], [b,a], [a,a]];
    const small = fitCount([box(0, 40)], 124);
    const large = fitCount([box(0, 100)], 124);
    assert.ok(large.size > small.size);
    assert.ok(small.size > fitCount([box(0, 40)], 12345).size);
    const hole = fitCount([box(0, 100), box(30, 70)], 124);
    assert.ok(hole.x < 30 || hole.x > 70 || hole.y < 30 || hole.y > 70);
    assert.ok(Math.hypot(3 * 0.64, 1.15) * hole.size + 4 <= 2 * hole.radius);
    assert.equal(fitCount([[[0,0],[0,6],[100,6],[100,0],[0,0]]], 1), undefined);
});
