import { createElement, type ComponentType, type SVGProps } from 'react';
import { wrapIcon, type IconProps } from './wrapIcon.tsx';
import AppLogoSvg from './brand/app-logo.svg?react';
import AppLogoIconSvg from './brand/app-logo-icon.svg?react';
import AstroImageSvg from './brand/astro-image.svg?react';
import AstroPictureSvg from './brand/astro-picture.svg?react';
import ColorTypeSvgRaw from './style-panel/variable/color-type.svg?raw';
import NumberTypeSvgRaw from './style-panel/variable/number-type.svg?raw';
import FontFamilyTypeSvgRaw from './style-panel/variable/font-family-type.svg?raw';
import SizeTypeSvgRaw from './style-panel/variable/size-type.svg?raw';
import ASvg from './elements/a.svg?react';
import ButtonSvg from './elements/button.svg?react';
import CustomSvg from './elements/custom.svg?react';
import DivSvg from './elements/div.svg?react';
import FormSvg from './elements/form.svg?react';
import H1Svg from './elements/h1.svg?react';
import H2Svg from './elements/h2.svg?react';
import H3Svg from './elements/h3.svg?react';
import H4Svg from './elements/h4.svg?react';
import H5Svg from './elements/h5.svg?react';
import H6Svg from './elements/h6.svg?react';
import ImgSvg from './elements/img.svg?react';
import InputSvg from './elements/input.svg?react';
import LiSvg from './elements/li.svg?react';
import ListSvg from './elements/list.svg?react';
import NavSvg from './elements/nav.svg?react';
import PSvg from './elements/p.svg?react';
import SectionSvg from './elements/section.svg?react';
import SelectSvg from './elements/select.svg?react';
import SlotSvg from './elements/slot.svg?react';
import VideoSvg from './elements/video.svg?react';
import ArrowDownSvg from './ui/arrow-down.svg?react';
import AssetManagerSvg from './ui/asset-manager.svg?react';
import BracesSvg from './ui/braces.svg?react';
import BranchSvg from './ui/branch.svg?react';
import CalendarSvg from './ui/calendar.svg?react';
import CanvasSvg from './ui/canvas.svg?react';
import CheckSvg from './ui/check.svg?react';
import ChevronDownSvg from './ui/chevron-down.svg?react';
import ChevronLeftSvg from './ui/chevron-left.svg?react';
import ChevronRightSvg from './ui/chevron-right.svg?react';
import ChevronUpSvg from './ui/chevron-up.svg?react';
import CloseSvg from './ui/close.svg?react';
import CmsSvg from './ui/cms.svg?react';
import CodeSvg from './ui/code.svg?react';
import CollapseVerticalSvg from './ui/collapse-vertical.svg?react';
import CollectionSvg from './ui/collection.svg?react';
import CommentSvg from './ui/comment.svg?react';
import ComponentFillSvg from './ui/component-fill.svg?react';
import ComponentPlusSvg from './ui/component-plus.svg?react';
import ComponentPropertiesSvg from './ui/component-properties.svg?react';
import ComponentSvg from './ui/component.svg?react';
import CopySvg from './ui/copy.svg?react';
import CornerSvg from './ui/corner.svg?react';
import DesktopSvg from './ui/desktop.svg?react';
import DragSvg from './ui/drag.svg?react';
import DropletSvg from './ui/droplet.svg?react';
import EaseSvg from './ui/ease.svg?react';
import ElementComponentSvg from './ui/element-component.svg?react';
import ExpandVerticalSvg from './ui/expand-vertical.svg?react';
import EyedropperSvg from './ui/eyedropper.svg?react';
import ExternalSvg from './ui/external.svg?react';
import ShowSvg from './ui/show.svg?react';
import FieldNumberSvg from './ui/field-number.svg?react';
import FieldSwitchSvg from './ui/field-switch.svg?react';
import FileSvg from './ui/file.svg?react';
import FolderDefaultSvg from './ui/folder-default.svg?react';
import FolderOpenSvg from './ui/folder-open.svg?react';
import FolderPlusSvg from './ui/folder-plus.svg?react';
import FolderSvg from './ui/folder.svg?react';
import FrameworkSvg from './ui/framework.svg?react';
import GearSvg from './ui/gear.svg?react';
import HelpCircleSvg from './ui/help-circle.svg?react';
import HideSvg from './ui/hide.svg?react';
import HistorySvg from './ui/history.svg?react';
import KeyboardSvg from './ui/keyboard.svg?react';
import LayersSvg from './ui/layers.svg?react';
import LayoutSvg from './ui/layout.svg?react';
import MailSvg from './ui/mail.svg?react';
import MaximizeSvg from './ui/maximize.svg?react';
import MergeSvg from './ui/merge.svg?react';
import MinusSvg from './ui/minus.svg?react';
import MoreSvg from './ui/more.svg?react';
import NavigatorSvg from './ui/navigator.svg?react';
import PagePanelSvg from './ui/page-panel.svg?react';
import PanelCollapseSvg from './ui/panel-collapse.svg?react';
import ParagraphSvg from './ui/paragraph.svg?react';
import PencilSvg from './ui/pencil.svg?react';
import PhoneCallSvg from './ui/phone-call.svg?react';
import PhoneSvg from './ui/phone.svg?react';
import PlusSvg from './ui/plus.svg?react';
import PointerEventsNoneSvg from './ui/pointer-events-none.svg?react';
import PreviewSvg from './ui/preview.svg?react';
import RefreshSvg from './ui/refresh.svg?react';
import RepeatSvg from './ui/repeat.svg?react';
import ResetSvg from './ui/reset.svg?react';
import ResetLabelSvg from './ui/reset-label.svg?react';
import RestoreDockSvg from './ui/restore-dock.svg?react';
import SaveSvg from './ui/save.svg?react';
import SearchSvg from './ui/search.svg?react';
import SpaceSvg from './ui/space.svg?react';
import SparkleSvg from './ui/sparkle.svg?react';
import SwitchSvg from './ui/switch.svg?react';
import TabletSvg from './ui/tablet.svg?react';
import TagSvg from './ui/tag.svg?react';
import TerminalSvg from './ui/terminal.svg?react';
import TextSvg from './ui/text.svg?react';
import TrashSvg from './ui/trash.svg?react';
import UploadCloudSvg from './ui/upload-cloud.svg?react';
import UploadSvg from './ui/upload.svg?react';
import VariableTextSizeSvg from './ui/variable-text-size.svg?react';
import VariableSvg from './ui/variable.svg?react';
import CornerBlSvg from './style-panel/border/corner-bl.svg?react';
import CornerBrSvg from './style-panel/border/corner-br.svg?react';
import CornerTlSvg from './style-panel/border/corner-tl.svg?react';
import CornerTrSvg from './style-panel/border/corner-tr.svg?react';
import AlignBaselineSvg from './style-panel/align/align-baseline.svg?react';
import AlignColBaselineSvg from './style-panel/align/align-col-baseline.svg?react';
import AlignCenterSvg from './style-panel/align/align-center.svg?react';
import AlignEndSvg from './style-panel/align/align-end.svg?react';
import AlignItemsBaselineSvg from './style-panel/align/align-items-baseline.svg?react';
import AlignItemsCenterSvg from './style-panel/align/align-items-center.svg?react';
import AlignItemsEndSvg from './style-panel/align/align-items-end.svg?react';
import AlignItemsStartSvg from './style-panel/align/align-items-start.svg?react';
import AlignItemsStretchSvg from './style-panel/align/align-items-stretch.svg?react';
import AlignSelfBaselineSvg from './style-panel/align/align-self-baseline.svg?react';
import AlignSelfCenterSvg from './style-panel/align/align-self-center.svg?react';
import AlignSelfEndSvg from './style-panel/align/align-self-end.svg?react';
import AlignSelfStartSvg from './style-panel/align/align-self-start.svg?react';
import AlignSelfStretchSvg from './style-panel/align/align-self-stretch.svg?react';
import AlignStartSvg from './style-panel/align/align-start.svg?react';
import AlignStretchSvg from './style-panel/align/align-stretch.svg?react';
import BaselineArrowSvg from './style-panel/align/baseline-arrow.svg?react';
import BaselineLetterSvg from './style-panel/align/baseline-letter.svg?react';
import JustifyCenterSvg from './style-panel/align/justify-center.svg?react';
import JustifyEndSvg from './style-panel/align/justify-end.svg?react';
import JustifySpaceAroundSvg from './style-panel/align/justify-space-around.svg?react';
import JustifySpaceBetweenSvg from './style-panel/align/justify-space-between.svg?react';
import JustifyStartSvg from './style-panel/align/justify-start.svg?react';
import CursorAliasSvg from './style-panel/cursor/cursor-alias.svg?react';
import CursorAutoSvg from './style-panel/cursor/cursor-auto.svg?react';
import CursorCellSvg from './style-panel/cursor/cursor-cell.svg?react';
import CursorColResizeSvg from './style-panel/cursor/cursor-col-resize.svg?react';
import CursorContextMenuSvg from './style-panel/cursor/cursor-context-menu.svg?react';
import CursorCopySvg from './style-panel/cursor/cursor-copy.svg?react';
import CursorCrosshairSvg from './style-panel/cursor/cursor-crosshair.svg?react';
import CursorDefaultSvg from './style-panel/cursor/cursor-default.svg?react';
import CursorEResizeSvg from './style-panel/cursor/cursor-e-resize.svg?react';
import CursorEwResizeSvg from './style-panel/cursor/cursor-ew-resize.svg?react';
import CursorGrabSvg from './style-panel/cursor/cursor-grab.svg?react';
import CursorGrabbingSvg from './style-panel/cursor/cursor-grabbing.svg?react';
import CursorHelpSvg from './style-panel/cursor/cursor-help.svg?react';
import CursorMoveSvg from './style-panel/cursor/cursor-move.svg?react';
import CursorNResizeSvg from './style-panel/cursor/cursor-n-resize.svg?react';
import CursorNeResizeSvg from './style-panel/cursor/cursor-ne-resize.svg?react';
import CursorNeswResizeSvg from './style-panel/cursor/cursor-nesw-resize.svg?react';
import CursorNoneSvg from './style-panel/cursor/cursor-none.svg?react';
import CursorNotAllowedSvg from './style-panel/cursor/cursor-not-allowed.svg?react';
import CursorNsResizeSvg from './style-panel/cursor/cursor-ns-resize.svg?react';
import CursorNwResizeSvg from './style-panel/cursor/cursor-nw-resize.svg?react';
import CursorNwseResizeSvg from './style-panel/cursor/cursor-nwse-resize.svg?react';
import CursorPointerSvg from './style-panel/cursor/cursor-pointer.svg?react';
import CursorProgressSvg from './style-panel/cursor/cursor-progress.svg?react';
import CursorRowResizeSvg from './style-panel/cursor/cursor-row-resize.svg?react';
import CursorSResizeSvg from './style-panel/cursor/cursor-s-resize.svg?react';
import CursorSeResizeSvg from './style-panel/cursor/cursor-se-resize.svg?react';
import CursorSwResizeSvg from './style-panel/cursor/cursor-sw-resize.svg?react';
import CursorTextSvg from './style-panel/cursor/cursor-text.svg?react';
import CursorVerticalTextSvg from './style-panel/cursor/cursor-vertical-text.svg?react';
import CursorWResizeSvg from './style-panel/cursor/cursor-w-resize.svg?react';
import CursorWaitSvg from './style-panel/cursor/cursor-wait.svg?react';
import CursorZoomInSvg from './style-panel/cursor/cursor-zoom-in.svg?react';
import CursorZoomOutSvg from './style-panel/cursor/cursor-zoom-out.svg?react';
import ColumnReverseWrapReverseSvg from './style-panel/direction/column-reverse-wrap-reverse.svg?react';
import ColumnReverseWrapSvg from './style-panel/direction/column-reverse-wrap.svg?react';
import ColumnWrapReverseSvg from './style-panel/direction/column-wrap-reverse.svg?react';
import ColumnWrapSvg from './style-panel/direction/column-wrap.svg?react';
import FlexColumnReverseSvg from './style-panel/direction/flex-column-reverse.svg?react';
import FlexColumnSvg from './style-panel/direction/flex-column.svg?react';
import FlexRowReverseSvg from './style-panel/direction/flex-row-reverse.svg?react';
import FlexRowSvg from './style-panel/direction/flex-row.svg?react';
import RowReverseWrapReverseSvg from './style-panel/direction/row-reverse-wrap-reverse.svg?react';
import RowReverseWrapSvg from './style-panel/direction/row-reverse-wrap.svg?react';
import RowWrapReverseSvg from './style-panel/direction/row-wrap-reverse.svg?react';
import RowWrapSvg from './style-panel/direction/row-wrap.svg?react';
import QuestionSvg from './style-panel/help/question.svg?react';
import LayerEyeSvg from './style-panel/layer/eye.svg?react';
import LayerEyeOffSvg from './style-panel/layer/eye-off.svg?react';
import OverflowCropSvg from './style-panel/overflow/crop.svg?react';
import OverflowScrollSvg from './style-panel/overflow/scroll.svg?react';
import PositionAbsoluteSvg from './style-panel/position/absolute.svg?react';
import PositionClearBothSvg from './style-panel/position/clear-both.svg?react';
import PositionClearLeftSvg from './style-panel/position/clear-left.svg?react';
import PositionClearRightSvg from './style-panel/position/clear-right.svg?react';
import PositionFixedSvg from './style-panel/position/fixed.svg?react';
import PositionFloatLeftSvg from './style-panel/position/float-left.svg?react';
import PositionFloatRightSvg from './style-panel/position/float-right.svg?react';
import PositionRelativeSvg from './style-panel/position/relative.svg?react';
import PositionStickySvg from './style-panel/position/sticky.svg?react';
import BorderBoxSvg from './style-panel/size/border-box.svg?react';
import ContentBoxSvg from './style-panel/size/content-box.svg?react';
import EasingGearSvg from './style-panel/easing/gear.svg?react';
import PauseSvg from './style-panel/easing/pause.svg?react';
import PlaySvg from './style-panel/easing/play.svg?react';
import FlexGrowSvg from './style-panel/flex-child/flex-grow.svg?react';
import FlexNoneSvg from './style-panel/flex-child/flex-none.svg?react';
import FlexShrinkSvg from './style-panel/flex-child/flex-shrink.svg?react';
import LockedSvg from './style-panel/gap/locked.svg?react';
import UnlockedSvg from './style-panel/gap/unlocked.svg?react';
import CenterHorizontallySvg from './style-panel/spacing/center-horizontally.svg?react';
import ContentCenterColSvg from './style-panel/grid/content-center-col.svg?react';
import ContentCenterRowSvg from './style-panel/grid/content-center-row.svg?react';
import ContentEndColSvg from './style-panel/grid/content-end-col.svg?react';
import ContentEndRowSvg from './style-panel/grid/content-end-row.svg?react';
import ContentSpaceAroundColSvg from './style-panel/grid/content-space-around-col.svg?react';
import ContentSpaceAroundRowSvg from './style-panel/grid/content-space-around-row.svg?react';
import ContentSpaceBetweenColSvg from './style-panel/grid/content-space-between-col.svg?react';
import ContentSpaceBetweenRowSvg from './style-panel/grid/content-space-between-row.svg?react';
import ContentStartColSvg from './style-panel/grid/content-start-col.svg?react';
import ContentStartRowSvg from './style-panel/grid/content-start-row.svg?react';
import ContentStretchColSvg from './style-panel/grid/content-stretch-col.svg?react';
import ContentStretchRowSvg from './style-panel/grid/content-stretch-row.svg?react';
import CustomizeSvg from './style-panel/grid/customize.svg?react';
import DenseSvg from './style-panel/grid/dense.svg?react';
import AreaSvg from './style-panel/grid-settings/area.svg?react';
import CollapseTracksSvg from './style-panel/grid-settings/collapse-tracks.svg?react';
import ExpandTracksSvg from './style-panel/grid-settings/expand-tracks.svg?react';
import TrackColAutoSvg from './style-panel/grid-settings/track-col-auto.svg?react';
import TrackColMinmaxSvg from './style-panel/grid-settings/track-col-minmax.svg?react';
import TrackColSizeSvg from './style-panel/grid-settings/track-col-size.svg?react';
import TrackRowAutoSvg from './style-panel/grid-settings/track-row-auto.svg?react';
import TrackRowMinmaxSvg from './style-panel/grid-settings/track-row-minmax.svg?react';
import TrackRowSizeSvg from './style-panel/grid-settings/track-row-size.svg?react';
import WarnSvg from './style-panel/grid-settings/warn.svg?react';
import EmbedCodeSvg from './style-panel/provenance/embed-code.svg?react';
import RotateXSvg from './style-panel/transform/rotate-x.svg?react';
import RotateYSvg from './style-panel/transform/rotate-y.svg?react';
import RotateZSvg from './style-panel/transform/rotate-z.svg?react';
import TransformLockSvg from './style-panel/transform/transform-lock.svg?react';
import TransformMoveSvg from './style-panel/transform/transform-move.svg?react';
import TransformRotateSvg from './style-panel/transform/transform-rotate.svg?react';
import TransformScaleSvg from './style-panel/transform/transform-scale.svg?react';
import TransformSkewSvg from './style-panel/transform/transform-skew.svg?react';
import TransformUnlockSvg from './style-panel/transform/transform-unlock.svg?react';
import TranslateXSvg from './style-panel/transform/translate-x.svg?react';
import TranslateYSvg from './style-panel/transform/translate-y.svg?react';
import TranslateZSvg from './style-panel/transform/translate-z.svg?react';
import GradientRepeatSvg from './style-panel/gradient/repeat.svg?react';
import GradientRotateCcwSvg from './style-panel/gradient/rotate-ccw.svg?react';
import GradientRotateCwSvg from './style-panel/gradient/rotate-cw.svg?react';
import RadialClosestCornerSvg from './style-panel/gradient/radial-closest-corner.svg?react';
import RadialClosestSideSvg from './style-panel/gradient/radial-closest-side.svg?react';
import RadialFarthestCornerSvg from './style-panel/gradient/radial-farthest-corner.svg?react';
import RadialFarthestSideSvg from './style-panel/gradient/radial-farthest-side.svg?react';
import ColorTypeSvg from './style-panel/variable/color-type.svg?react';
import FontFamilyTypeSvg from './style-panel/variable/font-family-type.svg?react';
import NumberTypeSvg from './style-panel/variable/number-type.svg?react';
import PercentageTypeSvg from './style-panel/variable/percentage-type.svg?react';
import SizeTypeSvg from './style-panel/variable/size-type.svg?react';

export const ElementLinkIcon = wrapIcon(ASvg);
export { ElementLinkIcon as AIcon };
export const ButtonIcon = wrapIcon(ButtonSvg);
export const CustomIcon = wrapIcon(CustomSvg);
export const DivIcon = wrapIcon(DivSvg);
export const FormIcon = wrapIcon(FormSvg);
export const H1Icon = wrapIcon(H1Svg);
export const H2Icon = wrapIcon(H2Svg);
export const H3Icon = wrapIcon(H3Svg);
export const H4Icon = wrapIcon(H4Svg);
export const H5Icon = wrapIcon(H5Svg);
export const H6Icon = wrapIcon(H6Svg);
export const ImgIcon = wrapIcon(ImgSvg);
export const InputIcon = wrapIcon(InputSvg);
export const LiIcon = wrapIcon(LiSvg);
export const ListIcon = wrapIcon(ListSvg);
export const NavIcon = wrapIcon(NavSvg);
export const PIcon = wrapIcon(PSvg);
export const SectionIcon = wrapIcon(SectionSvg);
export const SelectIcon = wrapIcon(SelectSvg);
export const SlotIcon = wrapIcon(SlotSvg);
export const VideoIcon = wrapIcon(VideoSvg);
export const ArrowDownIcon = wrapIcon(ArrowDownSvg);
export const AssetManagerIcon = wrapIcon(AssetManagerSvg);
export const AstroImageIcon = wrapIcon(AstroImageSvg);
export const AstroPictureIcon = wrapIcon(AstroPictureSvg);
export const BracesIcon = wrapIcon(BracesSvg);
export const BranchIcon = wrapIcon(BranchSvg);
export const CalendarIcon = wrapIcon(CalendarSvg);
export const CanvasIcon = wrapIcon(CanvasSvg);
export const CheckIcon = wrapIcon(CheckSvg);
export const ChevronDownIcon = wrapIcon(ChevronDownSvg);
export const ChevronLeftIcon = wrapIcon(ChevronLeftSvg);
export const ChevronRightIcon = wrapIcon(ChevronRightSvg);
export const ChevronUpIcon = wrapIcon(ChevronUpSvg);
export const CloseIcon = wrapIcon(CloseSvg);
export const CmsIcon = wrapIcon(CmsSvg);
export const CodeIcon = wrapIcon(CodeSvg);
export const CollapseVerticalIcon = wrapIcon(CollapseVerticalSvg);
export const CollectionIcon = wrapIcon(CollectionSvg);
export const CommentIcon = wrapIcon(CommentSvg);
export const ComponentFillIcon = wrapIcon(ComponentFillSvg);
export const ComponentPlusIcon = wrapIcon(ComponentPlusSvg);
export const ComponentPropertiesIcon = wrapIcon(ComponentPropertiesSvg);
export const ComponentIcon = wrapIcon(ComponentSvg);
export const CopyIcon = wrapIcon(CopySvg);
export const CornerBlIcon = wrapIcon(CornerBlSvg);
export const CornerBrIcon = wrapIcon(CornerBrSvg);
export const CornerIcon = wrapIcon(CornerSvg);
export const CornerTlIcon = wrapIcon(CornerTlSvg);
export const CornerTrIcon = wrapIcon(CornerTrSvg);
export const DesktopIcon = wrapIcon(DesktopSvg);
export const DragIcon = wrapIcon(DragSvg);
export const DropletIcon = wrapIcon(DropletSvg);
export const EaseIcon = wrapIcon(EaseSvg);
export const ElementComponentIcon = wrapIcon(ElementComponentSvg);
export const ExpandVerticalIcon = wrapIcon(ExpandVerticalSvg);
export const EyedropperIcon = wrapIcon(EyedropperSvg);
export const ExternalIcon = wrapIcon(ExternalSvg);
export const ShowIcon = wrapIcon(ShowSvg);
export const FieldNumberIcon = wrapIcon(FieldNumberSvg);
export const FieldSwitchIcon = wrapIcon(FieldSwitchSvg);
export const FileIcon = wrapIcon(FileSvg);
export const FolderDefaultIcon = wrapIcon(FolderDefaultSvg);
export const FolderOpenIcon = wrapIcon(FolderOpenSvg);
export const FolderPlusIcon = wrapIcon(FolderPlusSvg);
export const FolderIcon = wrapIcon(FolderSvg);
export const FrameworkIcon = wrapIcon(FrameworkSvg);
export const GearIcon = wrapIcon(GearSvg);
export const HelpCircleIcon = wrapIcon(HelpCircleSvg);
export const HideIcon = wrapIcon(HideSvg);
export const HistoryIcon = wrapIcon(HistorySvg);
export const KeyboardIcon = wrapIcon(KeyboardSvg);
export const LayersIcon = wrapIcon(LayersSvg);
export const LayoutIcon = wrapIcon(LayoutSvg);
export const MailIcon = wrapIcon(MailSvg);
export const MaximizeIcon = wrapIcon(MaximizeSvg);
export const MergeIcon = wrapIcon(MergeSvg);
export const MinusIcon = wrapIcon(MinusSvg);
export const MoreIcon = wrapIcon(MoreSvg);
export const NavigatorIcon = wrapIcon(NavigatorSvg);
export const PagePanelIcon = wrapIcon(PagePanelSvg);
export const PanelCollapseIcon = wrapIcon(PanelCollapseSvg);
export const ParagraphIcon = wrapIcon(ParagraphSvg);
export const PencilIcon = wrapIcon(PencilSvg);
export const PhoneCallIcon = wrapIcon(PhoneCallSvg);
export const PhoneIcon = wrapIcon(PhoneSvg);
export const PlusIcon = wrapIcon(PlusSvg);
export const PointerEventsNoneIcon = wrapIcon(PointerEventsNoneSvg);
export const PreviewIcon = wrapIcon(PreviewSvg);
export const RefreshIcon = wrapIcon(RefreshSvg);
export const RepeatIcon = wrapIcon(RepeatSvg);
export const ResetIcon = wrapIcon(ResetSvg);
export const ResetLabelIcon = wrapIcon(ResetLabelSvg);
export const RestoreDockIcon = wrapIcon(RestoreDockSvg);
export const SaveIcon = wrapIcon(SaveSvg);
export const SearchIcon = wrapIcon(SearchSvg);
export const SpaceIcon = wrapIcon(SpaceSvg);
export const SparkleIcon = wrapIcon(SparkleSvg);
export const SwitchIcon = wrapIcon(SwitchSvg);
export const TabletIcon = wrapIcon(TabletSvg);
export const TagIcon = wrapIcon(TagSvg);
export const TerminalIcon = wrapIcon(TerminalSvg);
export const TextIcon = wrapIcon(TextSvg);
export const TrashIcon = wrapIcon(TrashSvg);
export const UploadCloudIcon = wrapIcon(UploadCloudSvg);
export const UploadIcon = wrapIcon(UploadSvg);
export const VariableTextSizeIcon = wrapIcon(VariableTextSizeSvg);
export const VariableIcon = wrapIcon(VariableSvg);
export const AlignBaselineIcon = wrapIcon(AlignBaselineSvg);
export const AlignColBaselineIcon = wrapIcon(AlignColBaselineSvg);
export const AlignCenterIcon = wrapIcon(AlignCenterSvg);
export const AlignEndIcon = wrapIcon(AlignEndSvg);
export const AlignItemsBaselineIcon = wrapIcon(AlignItemsBaselineSvg);
export const AlignItemsCenterIcon = wrapIcon(AlignItemsCenterSvg);
export const AlignItemsEndIcon = wrapIcon(AlignItemsEndSvg);
export const AlignItemsStartIcon = wrapIcon(AlignItemsStartSvg);
export const AlignItemsStretchIcon = wrapIcon(AlignItemsStretchSvg);
export const AlignSelfBaselineIcon = wrapIcon(AlignSelfBaselineSvg);
export const AlignSelfCenterIcon = wrapIcon(AlignSelfCenterSvg);
export const AlignSelfEndIcon = wrapIcon(AlignSelfEndSvg);
export const AlignSelfStartIcon = wrapIcon(AlignSelfStartSvg);
export const AlignSelfStretchIcon = wrapIcon(AlignSelfStretchSvg);
export const AlignStartIcon = wrapIcon(AlignStartSvg);
export const AlignStretchIcon = wrapIcon(AlignStretchSvg);
export const BaselineArrowIcon = wrapIcon(BaselineArrowSvg);
export const BaselineLetterIcon = wrapIcon(BaselineLetterSvg);
export const JustifyCenterIcon = wrapIcon(JustifyCenterSvg);
export const JustifyEndIcon = wrapIcon(JustifyEndSvg);
export const JustifySpaceAroundIcon = wrapIcon(JustifySpaceAroundSvg);
export const JustifySpaceBetweenIcon = wrapIcon(JustifySpaceBetweenSvg);
export const JustifyStartIcon = wrapIcon(JustifyStartSvg);
export const CursorAliasIcon = wrapIcon(CursorAliasSvg);
export const CursorAutoIcon = wrapIcon(CursorAutoSvg);
export const CursorCellIcon = wrapIcon(CursorCellSvg);
export const CursorColResizeIcon = wrapIcon(CursorColResizeSvg);
export const CursorContextMenuIcon = wrapIcon(CursorContextMenuSvg);
export const CursorCopyIcon = wrapIcon(CursorCopySvg);
export const CursorCrosshairIcon = wrapIcon(CursorCrosshairSvg);
export const CursorDefaultIcon = wrapIcon(CursorDefaultSvg);
export const CursorEResizeIcon = wrapIcon(CursorEResizeSvg);
export const CursorEwResizeIcon = wrapIcon(CursorEwResizeSvg);
export const CursorGrabIcon = wrapIcon(CursorGrabSvg);
export const CursorGrabbingIcon = wrapIcon(CursorGrabbingSvg);
export const CursorHelpIcon = wrapIcon(CursorHelpSvg);
export const CursorMoveIcon = wrapIcon(CursorMoveSvg);
export const CursorNResizeIcon = wrapIcon(CursorNResizeSvg);
export const CursorNeResizeIcon = wrapIcon(CursorNeResizeSvg);
export const CursorNeswResizeIcon = wrapIcon(CursorNeswResizeSvg);
export const CursorNoneIcon = wrapIcon(CursorNoneSvg);
export const CursorNotAllowedIcon = wrapIcon(CursorNotAllowedSvg);
export const CursorNsResizeIcon = wrapIcon(CursorNsResizeSvg);
export const CursorNwResizeIcon = wrapIcon(CursorNwResizeSvg);
export const CursorNwseResizeIcon = wrapIcon(CursorNwseResizeSvg);
export const CursorPointerIcon = wrapIcon(CursorPointerSvg);
export const CursorProgressIcon = wrapIcon(CursorProgressSvg);
export const CursorRowResizeIcon = wrapIcon(CursorRowResizeSvg);
export const CursorSResizeIcon = wrapIcon(CursorSResizeSvg);
export const CursorSeResizeIcon = wrapIcon(CursorSeResizeSvg);
export const CursorSwResizeIcon = wrapIcon(CursorSwResizeSvg);
export const CursorTextIcon = wrapIcon(CursorTextSvg);
export const CursorVerticalTextIcon = wrapIcon(CursorVerticalTextSvg);
export const CursorWResizeIcon = wrapIcon(CursorWResizeSvg);
export const CursorWaitIcon = wrapIcon(CursorWaitSvg);
export const CursorZoomInIcon = wrapIcon(CursorZoomInSvg);
export const CursorZoomOutIcon = wrapIcon(CursorZoomOutSvg);
export const ColumnReverseWrapReverseIcon = wrapIcon(ColumnReverseWrapReverseSvg);
export const ColumnReverseWrapIcon = wrapIcon(ColumnReverseWrapSvg);
export const ColumnWrapReverseIcon = wrapIcon(ColumnWrapReverseSvg);
export const ColumnWrapIcon = wrapIcon(ColumnWrapSvg);
export const FlexColumnReverseIcon = wrapIcon(FlexColumnReverseSvg);
export const FlexColumnIcon = wrapIcon(FlexColumnSvg);
export const FlexRowReverseIcon = wrapIcon(FlexRowReverseSvg);
export const FlexRowIcon = wrapIcon(FlexRowSvg);
export const RowReverseWrapReverseIcon = wrapIcon(RowReverseWrapReverseSvg);
export const RowReverseWrapIcon = wrapIcon(RowReverseWrapSvg);
export const RowWrapReverseIcon = wrapIcon(RowWrapReverseSvg);
export const RowWrapIcon = wrapIcon(RowWrapSvg);
export const QuestionIcon = wrapIcon(QuestionSvg);
export const EyeIcon = wrapIcon(LayerEyeSvg);
export const EyeOffIcon = wrapIcon(LayerEyeOffSvg);
export const CropIcon = wrapIcon(OverflowCropSvg);
export const ScrollIcon = wrapIcon(OverflowScrollSvg);
export const AbsoluteIcon = wrapIcon(PositionAbsoluteSvg);
export const ClearBothIcon = wrapIcon(PositionClearBothSvg);
export const ClearLeftIcon = wrapIcon(PositionClearLeftSvg);
export const ClearRightIcon = wrapIcon(PositionClearRightSvg);
export const FixedIcon = wrapIcon(PositionFixedSvg);
export const FloatLeftIcon = wrapIcon(PositionFloatLeftSvg);
export const FloatRightIcon = wrapIcon(PositionFloatRightSvg);
export const RelativeIcon = wrapIcon(PositionRelativeSvg);
export const StickyIcon = wrapIcon(PositionStickySvg);
export const BorderBoxIcon = wrapIcon(BorderBoxSvg);
export const ContentBoxIcon = wrapIcon(ContentBoxSvg);
export const GradientRepeatIcon = wrapIcon(GradientRepeatSvg);
export const RotateCcwIcon = wrapIcon(GradientRotateCcwSvg);
export const RotateCwIcon = wrapIcon(GradientRotateCwSvg);
export const RadialClosestCornerIcon = wrapIcon(RadialClosestCornerSvg);
export const RadialClosestSideIcon = wrapIcon(RadialClosestSideSvg);
export const RadialFarthestCornerIcon = wrapIcon(RadialFarthestCornerSvg);
export const RadialFarthestSideIcon = wrapIcon(RadialFarthestSideSvg);
export const EasingGearIcon = wrapIcon(EasingGearSvg);
export const PauseIcon = wrapIcon(PauseSvg);
export const PlayIcon = wrapIcon(PlaySvg);
export const FlexGrowIcon = wrapIcon(FlexGrowSvg);
export const FlexNoneIcon = wrapIcon(FlexNoneSvg);
export const FlexShrinkIcon = wrapIcon(FlexShrinkSvg);
export const LockedIcon = wrapIcon(LockedSvg);
export const UnlockedIcon = wrapIcon(UnlockedSvg);
export const CenterHorizontallyIcon = wrapIcon(CenterHorizontallySvg);
export const ContentCenterColIcon = wrapIcon(ContentCenterColSvg);
export const ContentCenterRowIcon = wrapIcon(ContentCenterRowSvg);
export const ContentEndColIcon = wrapIcon(ContentEndColSvg);
export const ContentEndRowIcon = wrapIcon(ContentEndRowSvg);
export const ContentSpaceAroundColIcon = wrapIcon(ContentSpaceAroundColSvg);
export const ContentSpaceAroundRowIcon = wrapIcon(ContentSpaceAroundRowSvg);
export const ContentSpaceBetweenColIcon = wrapIcon(ContentSpaceBetweenColSvg);
export const ContentSpaceBetweenRowIcon = wrapIcon(ContentSpaceBetweenRowSvg);
export const ContentStartColIcon = wrapIcon(ContentStartColSvg);
export const ContentStartRowIcon = wrapIcon(ContentStartRowSvg);
export const ContentStretchColIcon = wrapIcon(ContentStretchColSvg);
export const ContentStretchRowIcon = wrapIcon(ContentStretchRowSvg);
export const CustomizeIcon = wrapIcon(CustomizeSvg);
export const DenseIcon = wrapIcon(DenseSvg);
export const AreaIcon = wrapIcon(AreaSvg);
export const CollapseTracksIcon = wrapIcon(CollapseTracksSvg);
export const ExpandTracksIcon = wrapIcon(ExpandTracksSvg);
export const TrackColAutoIcon = wrapIcon(TrackColAutoSvg);
export const TrackColMinmaxIcon = wrapIcon(TrackColMinmaxSvg);
export const TrackColSizeIcon = wrapIcon(TrackColSizeSvg);
export const TrackRowAutoIcon = wrapIcon(TrackRowAutoSvg);
export const TrackRowMinmaxIcon = wrapIcon(TrackRowMinmaxSvg);
export const TrackRowSizeIcon = wrapIcon(TrackRowSizeSvg);
export const WarnIcon = wrapIcon(WarnSvg);
export const EmbedCodeIcon = wrapIcon(EmbedCodeSvg);
export const RotateXIcon = wrapIcon(RotateXSvg);
export const RotateYIcon = wrapIcon(RotateYSvg);
export const RotateZIcon = wrapIcon(RotateZSvg);
export const TransformLockIcon = wrapIcon(TransformLockSvg);
export const TransformMoveIcon = wrapIcon(TransformMoveSvg);
export const TransformRotateIcon = wrapIcon(TransformRotateSvg);
export const TransformScaleIcon = wrapIcon(TransformScaleSvg);
export const TransformSkewIcon = wrapIcon(TransformSkewSvg);
export const TransformUnlockIcon = wrapIcon(TransformUnlockSvg);
export const TranslateXIcon = wrapIcon(TranslateXSvg);
export const TranslateYIcon = wrapIcon(TranslateYSvg);
export const TranslateZIcon = wrapIcon(TranslateZSvg);
export const ColorTypeIcon = wrapIcon(ColorTypeSvg);
export const FontFamilyTypeIcon = wrapIcon(FontFamilyTypeSvg);
export const NumberTypeIcon = wrapIcon(NumberTypeSvg);
export const PercentageTypeIcon = wrapIcon(PercentageTypeSvg);
export const SizeTypeIcon = wrapIcon(SizeTypeSvg);

export const AppLogoIconIcon = wrapIcon(AppLogoIconSvg);

export function AppLogoIcon({ width = 260, className, style, ...rest }: SVGProps<SVGSVGElement> & { width?: number }) {
  return createElement(AppLogoSvg, {
    className,
    style: { display: 'block', height: 'auto', ...style },
    width,
    ...rest,
  });
}

const TAG_ICONS: Record<string, ComponentType<IconProps>> = {
  div: DivIcon,
  nav: NavIcon,
  img: ImgIcon,
  section: SectionIcon,
  ul: ListIcon,
  ol: ListIcon,
  li: LiIcon,
  a: ElementLinkIcon,
  h1: H1Icon,
  h2: H2Icon,
  h3: H3Icon,
  h4: H4Icon,
  h5: H5Icon,
  h6: H6Icon,
  p: PIcon,
  video: VideoIcon,
  form: FormIcon,
  input: InputIcon,
  textarea: InputIcon,
  select: SelectIcon,
  button: ButtonIcon,
  slot: SlotIcon,
};

export function elementIcon(tag: string, size = 12, className?: string) {
  const Icon = TAG_ICONS[String(tag).toLowerCase()] || CustomIcon;
  return createElement(Icon, { size, className });
}

export function astroAssetIcon(name: string, size = 14, className?: string) {
  const Icon = name === 'Picture' ? AstroPictureIcon : AstroImageIcon;
  return createElement(Icon, { size, className });
}

const VARIABLE_TYPE_GLYPH: Record<string, string> = {
  Color: ColorTypeSvgRaw,
  Number: NumberTypeSvgRaw,
  FontFamily: FontFamilyTypeSvgRaw,
  Size: SizeTypeSvgRaw,
};
export function variableTypeGlyph(type: string): string {
  return VARIABLE_TYPE_GLYPH[type] ?? VARIABLE_TYPE_GLYPH.Size;
}

const VARIABLE_KIND_ICONS: Record<string, ComponentType<IconProps>> = {
  color: ColorTypeIcon,
  number: NumberTypeIcon,
  font: FontFamilyTypeIcon,
  size: SizeTypeIcon,
};
const VARIABLE_KIND_LABELS: Record<string, string> = {
  color: 'Colour',
  number: 'Number',
  font: 'Text',
  size: 'Size',
};
export function variableTypeIcon(kind: string, size = 14, className?: string) {
  const Icon = VARIABLE_KIND_ICONS[kind] ?? SizeTypeIcon;
  const label = VARIABLE_KIND_LABELS[kind] ?? VARIABLE_KIND_LABELS.size;
  return createElement(Icon, { size, className, 'aria-label': label, 'aria-hidden': undefined });
}
