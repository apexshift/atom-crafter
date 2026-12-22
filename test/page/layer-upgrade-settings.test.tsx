// @vitest-environment jsdom
import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { LayerUpgradeBanner } from '../../electron-renderer/features/layer-upgrade/LayerUpgradeBanner.tsx';
import { ProjectSettingsDialog } from '../../electron-renderer/features/layer-upgrade/ProjectSettingsDialog.tsx';
import { CSS_LAYERS_DECLINED, CSS_LAYERS_VERSION } from '../../shared/cascadeLayers.ts';

afterEach(() => {
  cleanup();
});

describe('ProjectSettingsDialog', () => {
  test('offers the upgrade when cssLayers is unset', () => {
    render(<ProjectSettingsDialog cssLayers={null} onUpgrade={() => {}} onClose={() => {}} />);
    expect(screen.getByRole('button', { name: 'Upgrade styles to layers' })).toBeTruthy();
    expect(screen.getByText('Offer this project one upgrade to cascade layers.')).toBeTruthy();
  });

  test('hides the upgrade button when the project is already layered', () => {
    render(<ProjectSettingsDialog cssLayers={CSS_LAYERS_VERSION} onUpgrade={() => {}} onClose={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Upgrade styles to layers' })).toBeNull();
    expect(screen.getByText('This project already uses cascade layers.')).toBeTruthy();
  });

  test('still offers the upgrade after a decline', () => {
    render(<ProjectSettingsDialog cssLayers={CSS_LAYERS_DECLINED} onUpgrade={() => {}} onClose={() => {}} />);
    expect(screen.getByRole('button', { name: 'Upgrade styles to layers' })).toBeTruthy();
  });
});

describe('banner and settings follow cssLayers', () => {
  test('unset shows the banner; layered hides it and the settings upgrade', () => {
    const unset = render(
      <>
        <LayerUpgradeBanner onUpgrade={() => {}} onDecline={() => {}} onDismiss={() => {}} />
        <ProjectSettingsDialog cssLayers={null} onUpgrade={() => {}} onClose={() => {}} />
      </>,
    );
    expect(unset.getAllByRole('button', { name: 'Upgrade styles to layers' })).toHaveLength(2);

    unset.unmount();
    const layered = render(
      <>
        <ProjectSettingsDialog cssLayers={CSS_LAYERS_VERSION} onUpgrade={() => {}} onClose={() => {}} />
      </>,
    );
    expect(layered.queryByRole('status')).toBeNull();
    expect(layered.queryByRole('button', { name: 'Upgrade styles to layers' })).toBeNull();
  });
});
