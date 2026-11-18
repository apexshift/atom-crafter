// The sheet's two stacks, and the rows in them.
// This test measures real pixel heights in a running browser —
// jsdom reports every height as zero, so it cannot verify row alignment.

test.skip('vars-row-height — needs Electron for real layout measurements (jsdom has no layout)');
