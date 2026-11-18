// The panel's reset has to follow it through a portal.
// This test verifies CSS cascade and layout in portalled popovers —
// jsdom has no cascade and no layout, so it cannot detect the reset problem.

test.skip('panel-surface — needs Electron for real CSS cascade and layout (jsdom has no cascade)');
