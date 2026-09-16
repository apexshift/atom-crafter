import { createElement, type ComponentType } from 'react';
import { wrapIcon, type IconProps } from './wrapIcon.tsx';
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
import AstroImageSvg from './ui/astro-image.svg?react';
import AstroPictureSvg from './ui/astro-picture.svg?react';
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
import ExternalSvg from './ui/external.svg?react';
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

export const AIcon = wrapIcon(ASvg);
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
export const CornerIcon = wrapIcon(CornerSvg);
export const DesktopIcon = wrapIcon(DesktopSvg);
export const DragIcon = wrapIcon(DragSvg);
export const DropletIcon = wrapIcon(DropletSvg);
export const EaseIcon = wrapIcon(EaseSvg);
export const ElementComponentIcon = wrapIcon(ElementComponentSvg);
export const ExpandVerticalIcon = wrapIcon(ExpandVerticalSvg);
export const ExternalIcon = wrapIcon(ExternalSvg);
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

const TAG_ICONS: Record<string, ComponentType<IconProps>> = {
  div: DivIcon,
  nav: NavIcon,
  img: ImgIcon,
  section: SectionIcon,
  ul: ListIcon,
  ol: ListIcon,
  li: LiIcon,
  a: AIcon,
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
