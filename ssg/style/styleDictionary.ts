// Global Parameters

const blackColor = "#000000";
const extraDarkColor = "#101010";
const darkColor = "#303030";
const dimColor = "#707070";
const mediumColor = "#a0a0a0";
const lightColor = "#c0c0c0";
const lightYellowColor = "#d0c090";
const lightGreenColor = "#70c060";
const mediumYellowColor = "#b0a070";

const defaultTextAlign = "left";
const fullscreenBarTextAlign = "center";

const fullscreenLeftBarWidthPercent = 14;
const fullscreenTopBarHeightPercent = 12;
const fullscreenLeftBarLogoAreaHeightPercent = 14;
const fullscreenTopBarLogoAreaHeightPercent = 65;
const fullscreenPanelWidthPaddingPercent = 2.5;

const scrollbar_thickness = "17px";
const scrollbar_border_radius = "8px";
const scrollbar_border_thickness = "4px";

const space = {
	unit: {
		landscape: {
			vertical: 0.6,
			horizontal: 1,
		},
		portrait: {
			vertical: 1,
			horizontal: 2.5,
		},
	},
};

const regular_font_weight = 400;
const bold_font_weight = 800;
const fontScaleFactor_vmax = 0.7;
const fontScaleFactor_px = 1.0;
const font_vmax_min = 2.6;
const font_px_min = 16;
const fontScaleInc = 1.2;
const fontScaleInc2 = fontScaleInc*fontScaleInc;
const fontScaleInc3 = fontScaleInc*fontScaleInc*fontScaleInc;
const fontScaleInc4 = fontScaleInc*fontScaleInc*fontScaleInc*fontScaleInc;

// The widest a line of running text gets, in characters, and the share of it an image button takes beside its
// paragraph (see .imageButtonGroup).
const textMeasure_ch = 72;
const imageButtonShareOfMeasure = 0.24;

// Functions

// Areas

const absoluteArea = (leftPercent: number, rightPercent: number, topPercent: number, bottomPercent: number,
	widthPercent: number, heightPercent: number): string =>
`position: absolute;
\tdisplay: block;
\tleft: ${leftPercent}%;
\tright: ${rightPercent}%;
\ttop: ${topPercent}%;
\tbottom: ${bottomPercent}%;
\twidth: ${widthPercent}%;
\theight: ${heightPercent}%;`;

// An inline-block is centred on its line by its own rule: within text, the rule after "*" puts the rest on the baseline.
const areaDisplay = (nextline: boolean): string =>
	nextline ? "display: block;" : "display: inline-block;\n\tvertical-align: middle;";

const relativeArea = (nextline: boolean, maxWidth: string): string =>
`position: relative;
\t${areaDisplay(nextline)}
\tmax-width: ${maxWidth};`;

const relativeAndFlexibleArea = (nextline: boolean): string =>
`position: relative;
\t${areaDisplay(nextline)}
\tmax-width: none;
\twidth: fit-content;
\tblock-size: fit-content;`;

const relativeFixedSizeArea = (nextline: boolean, width: string, height: string): string =>
`position: relative;
\t${areaDisplay(nextline)}
\twidth: ${width};
\theight: ${height};`;

// Spacing

const spacing = (landscape: boolean, verticalScale: number, horizontalScale: number,
	suppressMargin: boolean = false, suppressPadding: boolean = false): string =>
{
	const unit = space.unit[landscape ? "landscape" : "portrait"];
	const verticalSize = (unit.vertical * verticalScale).toFixed(2);
	const horizontalSize = (unit.horizontal * horizontalScale).toFixed(2);
	const verticalPadding = suppressPadding ? "0" : `${verticalSize}%`;
	const horizontalPadding = suppressPadding ? "0" : `${horizontalSize}%`;
	const verticalMargin = suppressMargin ? "0" : `${verticalSize}%`;
	const horizontalMargin = suppressMargin ? "0" : `${horizontalSize}%`;
return `padding: ${verticalPadding} ${horizontalPadding} ${verticalPadding} ${horizontalPadding};
\tmargin: ${verticalMargin} ${horizontalMargin} ${verticalMargin} 0;`;
};

// Font

const font = (fontSize: string, isItalic: boolean, fontWeight: number): string =>
`font-size: ${fontSize};
\tfont-family: "Lucida Console", "Lucida Sans Typewriter", "Monaco", Consolas, ui-monospace, Menlo, monospace;
\tfont-style: ${isItalic ? "italic" : "normal"};
\tfont-weight: ${fontWeight};`;

// Frames

const simpleFrame = (backgroundColor: string, foregroundColor: string, opacity: number = 1): string =>
`background-color: ${backgroundColor};
\tcolor: ${foregroundColor};${(opacity < 1) ? `\n\topacity: ${opacity};` : ""}`;

const roundedFrame = (backgroundColor: string, foregroundColor: string, opacity: number = 1): string =>
simpleFrame(backgroundColor, foregroundColor, opacity) + "\n" +
`\tborder-radius: 2vmin;`;

const elevatedFrame = (backgroundColor: string, foregroundColor: string, borderColor: string,
	borderThickness: string = "1.25", opacity: number = 1): string =>
roundedFrame(backgroundColor, foregroundColor, opacity) + "\n" +
`\tborder-bottom: ${borderThickness}vmin ${borderColor} solid;` + "\n" +
`\tborder-right: ${borderThickness}vmin ${borderColor} solid;`;

const outlinedFrame = (backgroundColor: string, foregroundColor: string, borderColor: string,
	borderThickness: string = "1.25", opacity: number = 1): string =>
roundedFrame(backgroundColor, foregroundColor, opacity) + "\n" +
`\tborder: ${borderThickness}vmin ${borderColor} solid;`;

const underlinedFrame = (backgroundColor: string, foregroundColor: string, underlineColor: string,
	underlineThickness: string = "1.25", opacity: number = 1): string =>
simpleFrame(backgroundColor, foregroundColor, opacity) + "\n" +
`\tborder-bottom: ${underlineThickness}vmin ${underlineColor} solid;`;

// Elementary Styles

const fullscreen_whole_area = absoluteArea(
	0, 0, 0, 0,
	100, 100);

const fullscreen_left_bar_area = absoluteArea(
	0, 100 - fullscreenLeftBarWidthPercent, 0, 0,
	fullscreenLeftBarWidthPercent, 100);

const fullscreen_top_bar_area = absoluteArea(
	0, 0, 0, 100 - fullscreenTopBarHeightPercent,
	100, fullscreenTopBarHeightPercent);

const fullscreen_right_panel_area = absoluteArea(
	fullscreenLeftBarWidthPercent, 2*fullscreenPanelWidthPaddingPercent, 0, 0,
	100 - (fullscreenLeftBarWidthPercent + 2*fullscreenPanelWidthPaddingPercent), 100);

const fullscreen_bottom_panel_area = absoluteArea(
	0, fullscreenPanelWidthPaddingPercent, fullscreenTopBarHeightPercent, 0,
	100 - 2*fullscreenPanelWidthPaddingPercent, 100 - fullscreenTopBarHeightPercent);

const fullscreen_left_bar_logo_area = absoluteArea(
	0, 0, 0, 100 - fullscreenLeftBarLogoAreaHeightPercent,
	100, fullscreenLeftBarLogoAreaHeightPercent);

const fullscreen_left_bar_menu_area = absoluteArea(
	0, 0, fullscreenLeftBarLogoAreaHeightPercent, 0,
	100, 80);

const fullscreen_top_bar_logo_area = absoluteArea(
	0, 0, 0, 100 - fullscreenTopBarLogoAreaHeightPercent,
	100, fullscreenTopBarLogoAreaHeightPercent);

const fullscreen_top_bar_menu_area = absoluteArea(
	0, 0, fullscreenTopBarLogoAreaHeightPercent, 0,
	100, 100 - fullscreenTopBarLogoAreaHeightPercent);

const list_scroll_panel_area = (_?: any): string => relativeFixedSizeArea(true, `${(100).toFixed(2)}%`, `${(70).toFixed(2)}%`);

const getGraceWidthPercent = (landscape: boolean): number =>
	2 * space.unit[landscape ? "landscape" : "portrait"].horizontal;

const full_row_area = (landscape: boolean): string => relativeArea(true, `${(100).toFixed(2)}%`);
const near_full_row_area = (landscape: boolean): string => relativeArea(true, `${(98).toFixed(2)}%`);
const twoThirds_row_area = (landscape: boolean): string => relativeArea(true, `${(66 - getGraceWidthPercent(landscape)).toFixed(2)}%`);
const half_row_area = (landscape: boolean): string => relativeArea(true, `${(50 - getGraceWidthPercent(landscape)).toFixed(2)}%`);
const third_row_area = (landscape: boolean): string => relativeArea(true, `${(33 - getGraceWidthPercent(landscape)).toFixed(2)}%`);
const quarter_row_area = (landscape: boolean): string => relativeArea(true, `${(25 - getGraceWidthPercent(landscape)).toFixed(2)}%`);
const fifth_row_area = (landscape: boolean): string => relativeArea(true, `${(20 - getGraceWidthPercent(landscape)).toFixed(2)}%`);
const tiny_row_area = (_?: any): string => relativeArea(true, "1%");
const flexible_row_area = (_?: any): string => relativeAndFlexibleArea(true);

const full_col_area = (landscape: boolean): string => relativeArea(false, `${(100).toFixed(2)}%`);
const near_full_col_area = (landscape: boolean): string => relativeArea(false, `${(98).toFixed(2)}%`);
const twoThirds_col_area = (landscape: boolean): string => relativeArea(false, `${(66 - getGraceWidthPercent(landscape)).toFixed(2)}%`);
const half_col_area = (landscape: boolean): string => relativeArea(false, `${(50 - getGraceWidthPercent(landscape)).toFixed(2)}%`);
const third_col_area = (landscape: boolean): string => relativeArea(false, `${(33 - getGraceWidthPercent(landscape)).toFixed(2)}%`);
const quarter_col_area = (landscape: boolean): string => relativeArea(false, `${(25 - getGraceWidthPercent(landscape)).toFixed(2)}%`);
const fifth_col_area = (landscape: boolean): string => relativeArea(false, `${(20 - getGraceWidthPercent(landscape)).toFixed(2)}%`);
const tiny_col_area = (_?: any): string => relativeArea(false, "1%");
const flexible_col_area = (_?: any): string => relativeAndFlexibleArea(false);

const zero_spacing = (_?: any): string => "padding: 0 0 0 0; margin: 0 0 0 0;";
const xs_spacing = (landscape: boolean): string => spacing(landscape, 0.5, 1);
const s_spacing = (landscape: boolean): string => spacing(landscape, 1, 1);
const m_spacing = (landscape: boolean): string => spacing(landscape, 2, 2);
const l_spacing = (landscape: boolean): string => spacing(landscape, 3, 3);
const xl_spacing = (landscape: boolean): string => spacing(landscape, 4, 4);
const xxl_spacing = (landscape: boolean): string => spacing(landscape, 6, 6);

const xs_spacing_paddingOnly = (landscape: boolean): string => spacing(landscape, 0.5, 1, true, false);
const xs_spacing_marginOnly = (landscape: boolean): string => spacing(landscape, 0.5, 1, false, true);

const s_spacing_paddingOnly = (landscape: boolean): string => spacing(landscape, 1, 1, true, false);
const s_spacing_marginOnly = (landscape: boolean): string => spacing(landscape, 1, 1, false, true);

const m_spacing_paddingOnly = (landscape: boolean): string => spacing(landscape, 2, 1, true, false);
const m_spacing_marginOnly = (landscape: boolean): string => spacing(landscape, 2, 1, false, true);

const l_spacing_paddingOnly = (landscape: boolean): string => spacing(landscape, 3, 1, true, false);
const l_spacing_marginOnly = (landscape: boolean): string => spacing(landscape, 3, 1, false, true);

const xl_spacing_paddingOnly = (landscape: boolean): string => spacing(landscape, 4, 1, true, false);
const xl_spacing_marginOnly = (landscape: boolean): string => spacing(landscape, 4, 1, false, true);

const size_s_font = `min(${(font_vmax_min * fontScaleFactor_vmax).toFixed(2)}vmax, ${(font_px_min * fontScaleFactor_px).toFixed(2)}px)`;
const size_m_font = `min(${(font_vmax_min * fontScaleInc * fontScaleFactor_vmax).toFixed(2)}vmax, ${(font_px_min * fontScaleInc * fontScaleFactor_px).toFixed(2)}px)`;
const size_l_font = `min(${(font_vmax_min * fontScaleInc2 * fontScaleFactor_vmax).toFixed(2)}vmax, ${(font_px_min * fontScaleInc2 * fontScaleFactor_px).toFixed(2)}px)`;
const size_xl_font = `min(${(font_vmax_min * fontScaleInc3 * fontScaleFactor_vmax).toFixed(2)}vmax, ${(font_px_min * fontScaleInc3 * fontScaleFactor_px).toFixed(2)}px)`;
const size_xxl_font = `min(${(font_vmax_min * fontScaleInc4 * fontScaleFactor_vmax).toFixed(2)}vmax, ${(font_px_min * fontScaleInc4 * fontScaleFactor_px).toFixed(2)}px)`;

const s_font = font(size_s_font, false, regular_font_weight);
const s_italic_font = font(size_s_font, true, regular_font_weight);
const s_bold_font = font(size_s_font, false, bold_font_weight);
const m_font = font(size_m_font, true, regular_font_weight);
const m_bold_font = font(size_m_font, true, bold_font_weight);
const l_font = font(size_l_font, true, regular_font_weight);
const l_bold_font = font(size_l_font, true, bold_font_weight);
const xl_font = font(size_xl_font, true, regular_font_weight);
const xl_bold_font = font(size_xl_font, true, bold_font_weight);
const xxl_font = font(size_xxl_font, true, regular_font_weight);
const xxl_bold_font = font(size_xxl_font, true, bold_font_weight);

const transparent_frame = `opacity: 0;`;
const loading_screen_background_frame = simpleFrame("#000000", lightColor, 0.7);
const loading_screen_content_frame = elevatedFrame(lightYellowColor, darkColor, mediumYellowColor, "1.25");
const popup_screen_background_frame = simpleFrame("#000000", lightColor, 0.7);
const popup_screen_content_frame = elevatedFrame(darkColor, mediumColor, lightColor, "1.25");
const light_color_frame = simpleFrame(darkColor, lightColor);
const underlined_light_color_frame = underlinedFrame(darkColor, lightColor, lightColor);
const medium_color_frame = simpleFrame(darkColor, mediumColor);
const inverted_medium_color_frame = simpleFrame(mediumColor, darkColor);
const dim_color_frame = simpleFrame(darkColor, dimColor);
const lightYellow_color_frame = simpleFrame(darkColor, lightYellowColor);
const mediumYellow_color_frame = simpleFrame(darkColor, mediumYellowColor);
const linkImage_frame = elevatedFrame(darkColor, mediumColor, mediumColor);
const img_frame = roundedFrame(darkColor, lightColor);
const collapsible_content_frame = roundedFrame(blackColor, lightColor);
const snippet_frame = roundedFrame(extraDarkColor, lightGreenColor);
const excerpt_frame = roundedFrame(extraDarkColor, lightGreenColor);
const button_frame = elevatedFrame(extraDarkColor, mediumColor, dimColor, "0.5");
const text_input_frame = elevatedFrame(dimColor, lightColor, mediumColor, "0.25");
const list_scroll_panel_frame = outlinedFrame(darkColor, lightColor, dimColor, "0.1");
const list_item_frame = outlinedFrame(mediumColor, lightColor, lightColor, "0.1");
const image_button_glow = "drop-shadow(0 0 0.2vmin #fff6b0) drop-shadow(0 0 0.8vmin #ffe45c) drop-shadow(0 0 2vmin #ffd23f)";

// Orientation-Dependent Styles

const stylesForOrientation = (landscape: boolean): string =>
`
@supports(-moz-appearance:none) {
	* {
		scrollbar-width: ${landscape ? "auto" : "none"};
		scrollbar-color: ${dimColor} ${extraDarkColor};
	}
}
::-webkit-scrollbar {
	width: ${landscape ? scrollbar_thickness : "0"};
	height: ${landscape ? scrollbar_thickness : "0"};
}
::-webkit-scrollbar-track {
	background: ${extraDarkColor};
}
::-webkit-scrollbar-thumb {
	background: ${dimColor};
	border-radius: ${scrollbar_border_radius};
	border: ${scrollbar_border_thickness} solid ${extraDarkColor};
}
::-webkit-scrollbar-thumb:hover {
	background: ${mediumColor};
}
iframe {
	${full_row_area(landscape)}
	${m_spacing_marginOnly(landscape)}
	${l_bold_font}
	${medium_color_frame}
}
p {
	${full_row_area(landscape)}
	${xl_spacing_marginOnly(landscape)}
	${s_font}
	${light_color_frame}
}
h4 {
	${full_row_area(landscape)}
	${xl_spacing_marginOnly(landscape)}
	${m_bold_font}
	${dim_color_frame}
}
h3 {
	${full_row_area(landscape)}
	${xl_spacing_marginOnly(landscape)}
	${m_bold_font}
	${mediumYellow_color_frame}
}
h2 {
	${full_row_area(landscape)}
	${xl_spacing_marginOnly(landscape)}
	${xl_bold_font}
	${dim_color_frame}
}
h1 {
	${full_row_area(landscape)}
	${xl_spacing_marginOnly(landscape)}
	${xxl_bold_font}
	${lightYellow_color_frame}
}
hr {
	${full_row_area(landscape)}
	${m_spacing_marginOnly(landscape)}
	${light_color_frame}
}
.fullscreenBar {
	${landscape ? fullscreen_left_bar_area : fullscreen_top_bar_area}
	${zero_spacing(landscape)}
	${m_bold_font}
	${inverted_medium_color_frame}
	text-align: ${fullscreenBarTextAlign};
	z-index: 1;
	overflow: hidden;
}
.fullscreenPanel {
	${landscape ? fullscreen_right_panel_area : fullscreen_bottom_panel_area}
	margin: 0 0 0 0;
	padding: 0 ${fullscreenPanelWidthPaddingPercent}% 0 ${fullscreenPanelWidthPaddingPercent}%;
	${l_bold_font}
	${medium_color_frame}
	overflow-y: scroll;
	overflow-x: auto;
}
.fullscreenBarLogo {
	${landscape ? fullscreen_left_bar_logo_area : fullscreen_top_bar_logo_area}
}
.fullscreenBarLogoImage {
	position: relative;
	display: block;
	max-width: 80%;
	max-height: 70%;
	margin: auto;
  	top: 50%;
  	-ms-transform: translateY(-50%);
  	transform: translateY(-50%);
}
.fullscreenBarMenu {
	${landscape ? fullscreen_left_bar_menu_area : fullscreen_top_bar_menu_area}
}
.fullscreenBarMenuButton {
	position: relative;
	display: ${landscape ? "block" : "inline-block"};
	${landscape ? "width: 100%;" : "top: 100%; -ms-transform: translateY(-100%); transform: translateY(-100%);"}
	max-height: 100%;
	${landscape ? xl_spacing_paddingOnly(landscape) : s_spacing_paddingOnly(landscape)}
	box-sizing: border-box;
	text-decoration: none;
}
.fullscreenBarMenuButton.idle {
	${inverted_medium_color_frame}
}
.fullscreenBarMenuButton.selected {
	${medium_color_frame}
}
.fullscreenBarMenuButton.idle:hover {
	color: ${lightYellowColor};
}
.fullscreenBarMenuButton.selected:hover {
	color: ${lightYellowColor};
}
.loadingScreen {
	${fullscreen_whole_area}
	${zero_spacing(landscape)}
	z-index: 900;

	.background {
		${fullscreen_whole_area}
		${zero_spacing(landscape)}
		${loading_screen_background_frame}
	}
	.content {
		position: absolute;
		min-width: 50%;
		top: 50%;
		left: 50%;
		transform: translate(-50%, -50%);
		${xxl_bold_font}
		${xl_spacing(landscape)}
		${loading_screen_content_frame}
		text-align: center;
		z-index: 901;
	}
}
.popupScreen {
	${fullscreen_whole_area}
	${zero_spacing(landscape)}
	z-index: 500;

	.background {
		${fullscreen_whole_area}
		${zero_spacing(landscape)}
		${popup_screen_background_frame}
	}
	.content {
		position: absolute;
		width: 80%;
		width: 80%;
		top: 50%;
		left: 50%;
		transform: translate(-50%, -50%);
		${s_font}
		${m_spacing(landscape)}
		${popup_screen_content_frame}
		overflow-y: scroll;
		z-index: 501;
	}
}
.s_image {
	${landscape ? quarter_col_area(landscape) : half_col_area(landscape)}
	${m_spacing_marginOnly(landscape)}
	${l_bold_font}
	${img_frame}
}
/* A paragraph and the image button that goes with it, together no wider than running text: the button beside the
   paragraph on a wide screen and under it on a tall one, small either way, so that what follows starts higher up
   the page. Unclipped, unlike everything else: the button's glow reaches past its box. */
.imageButtonGroup {
	display: flex;
	flex-direction: ${landscape ? "row" : "column"};
	align-items: center;
	overflow: visible;
}
.imageButtonGroup > p {
	${landscape ? "flex: 1 1 0;" : "align-self: stretch;"}
	min-width: 0;
	margin: 0;
}
/* As wide as its picture, up to a share of the group's width, and on a tall screen never wider than on a wide one. */
.imageButtonGroup > .imageButton {
	flex: 0 0 auto;
	max-width: ${landscape
		? `${imageButtonShareOfMeasure * 100}%`
		: `min(32%, ${(textMeasure_ch * imageButtonShareOfMeasure).toFixed(2)}ch)`};
	margin: ${landscape ? "0 0 0 2%" : "0.7em 0 0 0"};
	overflow: visible;
}
.imageButtonGroup > .imageButton > img {
	display: block;
	max-width: 100%;
	margin: 0;
}
.m_image {
	${landscape ? third_col_area(landscape) : full_col_area(landscape)}
	${m_spacing_marginOnly(landscape)}
	${l_bold_font}
	${img_frame}
}
.m_linkImage {
	${landscape ? third_col_area(landscape) : near_full_col_area(landscape)}
	${m_spacing_marginOnly(landscape)}
	${l_bold_font}
	${linkImage_frame}
}
.m_linkImage:hover {
	border-color: ${lightYellowColor};
}
.l_image {
	${landscape ? half_col_area(landscape) : full_col_area(landscape)}
	${m_spacing_marginOnly(landscape)}
	${l_bold_font}
	${img_frame}
}
.postEntryButton {
	${flexible_row_area(landscape)}
	${s_spacing(landscape)}
	${s_bold_font}
	${button_frame}
	text-decoration: none;
}
.postEntryButton:hover {
	border-color: ${lightYellowColor};
}
.pagePath {
	${s_spacing_marginOnly(landscape)}
	${s_font}
}
.listScrollPanel {
	${list_scroll_panel_area(landscape)}
	${s_spacing(landscape)}
	${list_scroll_panel_frame}
	overflow: auto;
}
.listItem {
	${flexible_row_area(landscape)}
	${s_spacing(landscape)}
	${s_font}
	${list_item_frame}
	text-decoration: none;
}
.inlineTextInput {
	${landscape ? flexible_col_area(landscape) : flexible_row_area(landscape)}
	${landscape ? s_spacing(landscape) : s_spacing(landscape)}
	${s_font}
	${text_input_frame}
}
.inlineLabel {
	${flexible_col_area(landscape)}
	${s_spacing(landscape)}
	${s_font}
	${medium_color_frame}
}
.inlineButton {
	${flexible_col_area(landscape)}
	${s_spacing(landscape)}
	${s_font}
	${button_frame}
	text-decoration: none;
}
.inlineButton:hover {
	border-color: ${lightYellowColor};
	cursor: pointer;
}
.inlineButton:disabled {
	opacity: 0.25;
	cursor: not-allowed;
}
.inlineButtonBig {
	${flexible_col_area(landscape)}
	${m_spacing(landscape)}
	${m_bold_font}
	${button_frame}
	text-decoration: none;
}
.inlineButtonBig:hover {
	border-color: ${lightYellowColor};
	cursor: pointer;
}
.inlineButtonBig:disabled {
	opacity: 0.25;
	cursor: not-allowed;
}
.inlineTabButton {
	${flexible_col_area(landscape)}
	${s_spacing(landscape)}
	${s_font}
	text-decoration: none;
}
.inlineTabButton.idle {
	${light_color_frame}
}
.inlineTabButton.selected {
	${underlined_light_color_frame}
}
.inlineTabButton.idle:hover {
	color: ${lightYellowColor};
}
.inlineTabButton.selected:hover {
	color: ${lightYellowColor};
}
/* Unclipped, unlike everything else: clipping would keep its contents' margins from collapsing with those around it. */
.collapsible {
	overflow: visible;
}
.collapsible > summary {
	${flexible_row_area(landscape)}
	${m_spacing_marginOnly(landscape)}
	${m_bold_font}
	${medium_color_frame}
	overflow: visible; /* the italic label's last letter leans past the box, which the global overflow rule would clip */
	cursor: pointer;
	-webkit-user-select: none;
	user-select: none;
}
.collapsible > summary::-webkit-details-marker {
	display: none;
}
.collapsible > summary::before {
	content: "";
	display: inline-block;
	margin-right: 0.5em;
	border-left: 0.6em solid;
	border-top: 0.3em solid transparent;
	border-bottom: 0.3em solid transparent;
	transition: transform 0.15s ease-out;
}
.collapsible[open] > summary::before {
	transform: rotate(90deg);
}
.collapsible[open] > summary > .collapsedLabel, .collapsible:not([open]) > summary > .expandedLabel {
	display: none;
}
/* On the baseline the triangle stands on, which the global middle alignment would drop the label below. */
.collapsible > summary > span {
	vertical-align: baseline;
}
.collapsible > summary:hover {
	color: ${lightYellowColor};
}
.collapsibleContent {
	${spacing(landscape, 1, 2, true)}
	${collapsible_content_frame}
}
/* Text and pictures paint the page's colour behind themselves; inside the black region they let it show through. */
.collapsibleContent :is(h1, h2, h3, p, hr, .highlight, .dim, .s_image, .m_image, .l_image) {
	background-color: transparent;
}
.snippet {
	${flexible_row_area(landscape)}
	${m_spacing(landscape)}
	${s_bold_font}
	${snippet_frame}
	white-space: nowrap;
	max-width: 100%;
	margin-right: 0; /* at full width, a right margin would still push the page sideways */
	box-sizing: border-box;
	overflow-x: auto;
}
/* A long code line scrolls within its block; the global overflow rule would otherwise clip it at the pre. */
.snippet pre, .snippet code {
	overflow: visible;
}
.excerpt {
	${full_row_area(landscape)}
	${m_spacing(landscape)}
	${s_italic_font}
	${excerpt_frame}
	white-space: pre-wrap;
	white-space: -moz-pre-wrap;
	white-space: -pre-wrap;
	white-space: -o-pre-wrap;
	word-wrap: break-word;
}
.zero_row {
	${tiny_row_area()}
	${zero_spacing()}
	${transparent_frame}
}
.xs_row {
	${tiny_row_area(landscape)}
	${xs_spacing(landscape)}
	${transparent_frame}
}
.s_row {
	${tiny_row_area(landscape)}
	${s_spacing(landscape)}
	${transparent_frame}
}
.m_row {
	${tiny_row_area(landscape)}
	${m_spacing(landscape)}
	${transparent_frame}
}
.l_row {
	${tiny_row_area(landscape)}
	${l_spacing(landscape)}
	${transparent_frame}
}
.xl_row {
	${tiny_row_area(landscape)}
	${xl_spacing(landscape)}
	${transparent_frame}
}
`;

// CSS

const css =
`/* These pages already carry a dark palette of their own, so a mobile browser set to darken web
   pages (Samsung Internet, Chrome on Android) only takes contrast away when it inverts them a
   second time. Naming a single supported scheme opts the page out of that pass; the keyword says
   which scheme the page is rendered against, not how the design looks, and "only light" is what
   leaves every authored colour, and every browser-drawn widget, exactly as written. */
:root {
	color-scheme: only light;
}
* {
	overflow: hidden;
	vertical-align: middle;
}
/* Markup within a line of text (bold, a link) stands on the line's baseline, which middle alignment would drop it below. */
:where(p, h1, h2, h3, h4, .excerpt) * {
	vertical-align: baseline;
}
body {
	${fullscreen_whole_area}
	${zero_spacing()}
	${s_font}
	${light_color_frame}
	text-align: ${defaultTextAlign};
	z-index: 0;
}
a:link {
  color: ${mediumColor};
}
a:visited {
  color: ${mediumColor};
}
a:hover {
  color: ${lightYellowColor};
}
a:active {
  color: ${mediumColor};
}
.dim {
	${dim_color_frame}
}
/* A readable measure for running text (in the panel, or in a collapsible group there, or with its image button),
   and a size that doesn't shrink with a phone's screen. */
.fullscreenPanel > p, .fullscreenPanel > h1, .fullscreenPanel > h3, .fullscreenPanel > hr, .fullscreenPanel > pre,
.collapsibleContent > p, .collapsibleContent > h1, .collapsibleContent > h3, .collapsibleContent > hr, .collapsibleContent > pre,
.imageButtonGroup {
	max-width: ${textMeasure_ch}ch;
}
.fullscreenPanel > p, .collapsibleContent > p, .imageButtonGroup, .imageButtonGroup > p, .fullscreenPanel .excerpt {
	font-size: ${(font_px_min * fontScaleFactor_px).toFixed(2)}px;
}
/* In its paragraph's own weight and slant, since its measure is counted in that font's characters. */
.imageButtonGroup {
	font-style: normal;
	font-weight: ${regular_font_weight};
}
.fullscreenPanel > p, .collapsibleContent > p, .imageButtonGroup {
	line-height: 1.6;
	margin-top: 1.1em;
	margin-bottom: 1.1em;
}
.highlight {
	${s_bold_font}
	${mediumYellow_color_frame}
}
.tag {
	${s_bold_font}
	${mediumYellow_color_frame}
}
.noTextDeco {
	text-decoration: none;
}
.imageButton {
	-webkit-tap-highlight-color: transparent;
}
/* Transparent, so that the glow follows the picture's own outline rather than the image's box. */
.imageButton img {
	background-color: transparent;
	transition: filter 0.15s ease-out, transform 0.08s ease-out;
}
@media (hover: hover) {
	.imageButton:hover img {
		filter: ${image_button_glow};
	}
}
/* iOS Safari applies :active only where a touch listener exists, hence the empty ontouchstart on these links. */
.imageButton:active img {
	filter: brightness(0.85) ${image_button_glow};
	transform: translateY(0.4vmin) scale(0.95);
}
/* Small, grey and faint, so as not to draw the eye; each comes back to its own colors when pointed at. */
.fullscreenPanel > .listingLinks {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 0.6em 1.2em;
	margin-top: 3em;
	margin-bottom: 0;
	font-size: ${(font_px_min * fontScaleFactor_px * 0.8).toFixed(2)}px;
}
.fullscreenPanel > .listingLinks + p {
	margin-top: 0.8em;
}
.listingLinks a {
	opacity: 0.35;
	filter: grayscale(1);
	text-decoration: none;
	transition: opacity 0.15s ease-out, filter 0.15s ease-out;
}
.listingLinks a:hover, .listingLinks a:focus-visible {
	opacity: 1;
	filter: none;
}
.listingLinks img {
	display: block;
	height: 20px;
	width: auto;
}

@media (orientation: landscape) {
	${stylesForOrientation(true)}
}

@media (orientation: portrait) {
	${stylesForOrientation(false)}
}`;

export default css;