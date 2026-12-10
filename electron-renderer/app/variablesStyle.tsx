import ColorSwatch from '../features/style-panel/components/ColorSwatch';
import VariableConnect from '../features/style-panel/VariableConnect';
import EasingEditor, { MiniCurve } from '../features/style-panel/EasingEditor';
import { easingToBezier, isEasing } from '../features/style-panel/lib/transition';
import { registerPopupLayer } from '../features/style-panel/lib/popup-layer';
import { useStyleStore } from '../features/style-panel/useStyleStore';

export const variablesStyleParts = {
  ColorSwatch,
  VariableConnect,
  EasingEditor,
  MiniCurve,
  isEasing,
  easingToBezier,
  registerPopupLayer,
  setHostProject(projectPath: string) {
    useStyleStore.getState().setHostData({ projectPath });
  },
};
