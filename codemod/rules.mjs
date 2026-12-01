// What changed between iink-ts 3.x and 5.x, as data the codemod applies.
// Every target name below was checked against the 5.x exports when this table was written.

const GUIDE = "https://github.com/MyScript/iinkTS/blob/master/MIGRATION.md"
const CHANGELOG_5_1 = "https://github.com/MyScript/iinkTS/blob/master/changelog/5.1.0.md"

/** @param {string} anchor */
export const guide = (anchor) => `${GUIDE}#${anchor}`

const V3_CANVAS_NAMES = [
  "AbstractEditor",
  "Editor",
  "EditorEvent",
  "EditorEventName",
  "EditorFactory",
  "EditorLayer",
  "EditorTool",
  "EditorWriteTool",
  "InkEditor",
  "InkEditorConfiguration",
  "InkEditorDeprecated",
  "InkEditorDeprecatedConfiguration",
  "InteractiveInkEditor",
  "InteractiveInkEditorConfiguration",
  "InteractiveInkSSREditor",
  "InteractiveInkSSREditorConfiguration",
  "DefaultInkEditorConfiguration",
  "DefaultInkEditorDeprecatedConfiguration",
  "DefaultInteractiveInkEditorConfiguration",
  "DefaultInteractiveInkSSREditorConfiguration",
  "TEditorConfiguration",
  "TEditorTriggerConfiguration",
  "TInkEditorConfiguration",
  "TInkEditorDeprecatedConfiguration",
  "TInkEditorDeprecatedOptions",
  "TInkEditorOptions",
  "TInteractiveInkEditorConfiguration",
  "TInteractiveInkEditorOptions",
  "TInteractiveInkSSREditorConfiguration",
  "TInteractiveInkSSREditorOptions",
]

const V3_CLIENT_NAMES = [
  "DefaultRecognizerHTTPV1Configuration",
  "DefaultRecognizerHTTPV2Configuration",
  "DefaultRecognizerHTTPV2RecognitionConfiguration",
  "DefaultRecognizerWebSocketConfiguration",
  "DefaultRecognizerWebSocketSSRConfiguration",
  "DefaultRecognizerWebSocketSSRRecognitionConfiguration",
  "RecognizerError",
  "RecognizerEvent",
  "RecognizerEventName",
  "RecognizerHTTPV1",
  "RecognizerHTTPV1Configuration",
  "RecognizerHTTPV2",
  "RecognizerHTTPV2Configuration",
  "RecognizerWebSocket",
  "RecognizerWebSocketConfiguration",
  "RecognizerWebSocketSSR",
  "RecognizerWebSocketSSRConfiguration",
  "TRecognizerHTTPV1Configuration",
  "TRecognizerHTTPV1PostConfiguration",
  "TRecognizerHTTPV1PostData",
  "TRecognizerHTTPV2Configuration",
  "TRecognizerHTTPV2PostConfiguration",
  "TRecognizerHTTPV2PostData",
  "TRecognizerHTTPV2RecognitionConfiguration",
  "TRecognizerWebSocketConfiguration",
  "TRecognizerWebSocketMessage",
  "TRecognizerWebSocketMessageAuthenticated",
  "TRecognizerWebSocketMessageContentChange",
  "TRecognizerWebSocketMessageContextlessGesture",
  "TRecognizerWebSocketMessageError",
  "TRecognizerWebSocketMessageExport",
  "TRecognizerWebSocketMessageGesture",
  "TRecognizerWebSocketMessageHMACChallenge",
  "TRecognizerWebSocketMessageIdle",
  "TRecognizerWebSocketMessageNewPart",
  "TRecognizerWebSocketMessagePartChange",
  "TRecognizerWebSocketMessagePong",
  "TRecognizerWebSocketMessageReceived",
  "TRecognizerWebSocketMessageType",
  "TRecognizerWebSocketSSRConfiguration",
  "TRecognizerWebSocketSSRMessage",
  "TRecognizerWebSocketSSRMessageContentChange",
  "TRecognizerWebSocketSSRMessageContentPackageDescriptionMessage",
  "TRecognizerWebSocketSSRMessageError",
  "TRecognizerWebSocketSSRMessageExport",
  "TRecognizerWebSocketSSRMessageHMACChallenge",
  "TRecognizerWebSocketSSRMessagePartChange",
  "TRecognizerWebSocketSSRMessageSVGPatch",
  "TRecognizerWebSocketSSRRecognitionConfiguration",
  "TTextRecognizerHTTPV2ConfConfiguration",
  "TTextRecognizerHTTPV2Configuration",
]

/** @param {string} name */
const toClientName = (name) =>
  name
    .replace(/RecognizerHTTPV(\d)/, "HTTPClientV$1")
    .replace("RecognizerWebSocketSSR", "WebSocketSSRClient")
    .replace("RecognizerWebSocket", "WebSocketClient")
    .replace("Recognizer", "Client")

/** Exported names that were renamed, old → new. */
export const RENAMED_EXPORTS = new Map([
  ...V3_CANVAS_NAMES.map((name) => [name, name.replace("Editor", "Canvas")]),
  ...V3_CLIENT_NAMES.map((name) => [name, toClientName(name)]),
  ...[
    "Decorator",
    "EdgeArc",
    "EdgeLine",
    "EdgePolyLine",
    "Eraser",
    "ShapeCircle",
    "ShapeEllipse",
    "ShapePolygon",
    "Stroke",
    "Text",
  ].map((name) => [`II${name}`, `T${name}`]),
  ...["Edge", "Shape", "Symbol", "SymbolChar"].map((name) => [`TII${name}`, `T${name}`]),
  ["TStrokeMinimal", "TStrokeCapture"],
  ["TTranslateContext", "TTransformContext"],
  ["TRotateContext", "TTransformContext"],
  ["TResizeContext", "TTransformContext"],
])

/** `Canvas.load` type constants, v3 → v4. */
export const RENAMED_CANVAS_TYPES = new Map([
  ["INTERACTIVEINK", "INTERACTIVE_INK"],
  ["INTERACTIVEINKSSR", "INTERACTIVE_INK_SSR"],
  ["INKV1", "INK_V1"],
  ["INKV2", "INK_V2"],
])

/** `LoggerCategory` members, also the keys of `configuration.logger`. */
export const RENAMED_LOGGER_CATEGORIES = new Map([
  ["EDITOR", "CANVAS"],
  ["RECOGNIZER", "CLIENT"],
  ["EDITOR_EVENT", "CANVAS_EVENT"],
])

const KINDS = { Circle: "Circle", Ellipse: "Ellipse", Line: "Line", Arc: "Arc", PolyLine: "PolyLine" }

/** @param {string} kind */
const shapeKindMembers = (kind) => ({
  create: `create${kind}`,
  createFromPartial: `create${kind}FromPartial`,
  createBetweenPoints: `create${kind}BetweenPoints`,
  updateBetweenPoints: `update${kind}BetweenPoints`,
  getSVGPath: `get${kind}Path`,
})

/** @param {string} kind */
const edgeKindMembers = (kind) => ({
  create: `create${kind}`,
  createFromPartial: `create${kind}FromPartial`,
  getResizePoints: `get${kind}ResizePoints`,
  getSVGPath: `get${kind}Path`,
  ...(kind === "Arc" ? {} : { moveVertex: `move${kind}Vertex` }),
})

const same = (...names) => Object.fromEntries(names.map((name) => [name, name]))
const POLYGON_KINDS = ["Triangle", "Parallelogram", "Rectangle", "Rhombus"]
const TEXT_MEMBERS = [
  "createFromPartial",
  "getChildrenOverlaps",
  "updateChildrenStyle",
  "updateChildrenFont",
  "getLabel",
  "toJSON",
]

/**
 * Every symbol `*Ops` of 4.x: the util it moved to, and each member's new name there.
 * A member missing from `members` was removed. `toWireStroke` is the one that became a function.
 * @type {Map<string, { util: string, members: Record<string, string> }>}
 */
export const OPS = new Map([
  [
    "StrokeOps",
    {
      util: "StrokeUtil",
      members: {
        create: "createEmpty",
        ...same("addPointer", "split", "substract", "createFromPartial", "getSVGPath"),
      },
    },
  ],
  ["ShapeOps", { util: "ShapeUtil", members: same("isShape", "isCircleShape", "isEllipseShape", "isPolygonShape") }],
  ["ShapeCircleOps", { util: "ShapeUtil", members: shapeKindMembers(KINDS.Circle) }],
  ["ShapeEllipseOps", { util: "ShapeUtil", members: shapeKindMembers(KINDS.Ellipse) }],
  [
    "ShapePolygonOps",
    {
      util: "ShapeUtil",
      members: {
        create: "createPolygon",
        createFromPartial: "createPolygonFromPartial",
        getSVGPath: "getPolygonPath",
        ...same(...POLYGON_KINDS.flatMap((kind) => [`create${kind}BetweenPoints`, `update${kind}BetweenPoints`])),
      },
    },
  ],
  ["EdgeOps", { util: "EdgeUtil", members: same("isEdge", "isLineEdge", "isArcEdge", "isPolyEdge") }],
  ["EdgeLineOps", { util: "EdgeUtil", members: edgeKindMembers(KINDS.Line) }],
  ["EdgeArcOps", { util: "EdgeUtil", members: edgeKindMembers(KINDS.Arc) }],
  ["EdgePolyLineOps", { util: "EdgeUtil", members: edgeKindMembers(KINDS.PolyLine) }],
  ["TextOps", { util: "TextUtil", members: { create: "createText", ...same(...TEXT_MEMBERS) } }],
  ["MathOps", { util: "MathUtil", members: { create: "createMath", ...same(...TEXT_MEMBERS) } }],
  [
    "DecoratorOps",
    {
      util: "DecoratorUtil",
      members: {
        create: "createDecorator",
        setBounds: "setTargetBounds",
        ...same("setTargetBounds", "computeVertices"),
      },
    },
  ],
])

/** `StrokeOps.formatToSend(stroke)` → `toWireStroke(stroke)`. */
export const OPS_TO_FUNCTION = new Map([["StrokeOps.formatToSend", "toWireStroke"]])

export const UTILS = new Set([...OPS.values()].map(({ util }) => util))

/** Export methods of 4.x: the format each one stands for, and whether it downloads. */
export const EXPORT_METHODS = new Map([
  ["downloadAsJson", { method: "download", format: "json" }],
  ["downloadAsSVG", { method: "download", format: "svg" }],
  ["downloadAsPNG", { method: "download", format: "png" }],
  ["downloadAsText", { method: "download", format: "text" }],
  ["printAsPDF", { method: "download", format: "pdf" }],
  ["toMarkdown", { method: "exportAs", format: "markdown" }],
  ["toMermaid", { method: "exportAs", format: "mermaid" }],
  ["toPlantUML", { method: "exportAs", format: "plantuml" }],
  ["toLLM", { method: "exportAs", format: "llm" }],
])

export const RENAMED_METHODS = new Map([["getRootSymbol", "getSymbol"]])

/** Messages of the marks left where the code needs a person. */
export const MARKS = {
  exportSelection: `the selection flag became \`{ scope: "selection" }\`: rewrite this call by hand. ${guide("exports-nine-methods-become-two")}`,
  removedExport: (name) => `\`${name}\` is no longer exported by iink-ts. ${guide("v4x--v500")}`,
  typeNotClass: (name) =>
    `\`${name}\` is a type now, not a class: build it with its util (\`StrokeUtil.createEmpty\`…). ${guide("a-ops-object-is-now-its-familys-util")}`,
  removedUtilMember: (name) =>
    `\`${name}\` was removed: geometry is computed now, nothing needs refreshing. ${guide("geometry-is-computed-not-stored")}`,
  getEdgeResizePoints: `use \`symbolRegistry.getUtilFor(symbol).getResizePoints(symbol)\`. ${guide("resize-handles-come-from-the-symbols-util")}`,
  changeLanguage: `use \`updateRecognitionConfiguration({ lang })\`. ${guide("changelanguage-becomes-updaterecognitionconfiguration")}`,
  POINTEREVENTS: `\`CanvasEventName.POINTEREVENTS\` was removed: it was never emitted. ${guide("canvaseventnamepointerevents-is-removed")}`,
  offlineQueueEnabled: `\`offlineQueueEnabled\` was removed: \`autoReconnect\` is the only reconnection switch. ${guide("autoreconnect-is-the-only-reconnection-switch")}`,
  hmacKey: `\`hmacKey\` is a string only: sign on your server with \`server.sign\`. ${guide("hmackey-is-a-string-only-sign-on-your-server-with-serversign")}`,
}

const FROM_PARTIAL = `use \`createSymbolFromPartial(partial)\`, or the util's \`create<Kind>FromPartial\`. ${guide("a-ops-object-is-now-its-familys-util")}`

/** 4.x `*Ops` members with no static left on the util they moved to. */
export const REMOVED_UTIL_MEMBERS = new Map([
  ["updateBounds", MARKS.removedUtilMember("updateBounds")],
  ["updateEdgeDerivedFields", MARKS.removedUtilMember("updateEdgeDerivedFields")],
  ["updateShapeDerivedFields", MARKS.removedUtilMember("updateShapeDerivedFields")],
  ["computeEdgeBounds", `use \`SymbolGeometry.boundsOf(edge)\`. ${guide("geometry-is-computed-not-stored")}`],
  [
    "overlaps",
    `ask the symbol's util: \`symbolRegistry.getUtilFor(symbol).overlaps(symbol, box)\`. ${guide("a-custom-symbolutil-describes-its-shape-not-its-geometry-record")}`,
  ],
  ["getEdgeResizePoints", MARKS.getEdgeResizePoints],
  ["createEdgeFromPartial", FROM_PARTIAL],
  ["createShapeFromPartial", FROM_PARTIAL],
])

/** Members and methods that need a person wherever they appear, on any object. */
export const MARKED_MEMBERS = new Map([
  [
    "updateSymbolsStyle",
    `\`InteractiveInkCanvas\` uses \`updateSymbols(ids, { style })\` (\`InkCanvas\` keeps \`updateSymbolsStyle\`). ${guide("one-call-updates-symbols-by-id-with-a-patch")}`,
  ],
  [
    "updateTextFontStyle",
    `use \`updateSymbols(ids, { font: { size, weight } })\`. ${guide("one-call-updates-symbols-by-id-with-a-patch")}`,
  ],
  ["updateDerivedFields", MARKS.removedUtilMember("updateDerivedFields")],
  [
    "computeGeometry",
    `\`computeGeometry\` is gone: return a \`Geometry2d\` from \`getGeometry\`. ${guide("a-custom-symbolutil-describes-its-shape-not-its-geometry-record")}`,
  ],
  [
    "hasBounds",
    `\`hasBounds\` was removed: a decorator has a box when \`targetBounds\` is set. ${guide("a-decorators-box-is-renamed-for-where-it-comes-from")}`,
  ],
  [
    "hasSingleMathSymbol",
    `\`hasSingleMathSymbol\` was removed: the menu acts on every selected stroke, text and math. ${CHANGELOG_5_1}#decorator-context-menu-on-strokes-texts-and-maths`,
  ],
  ["selectionFilterId", `the selection effect is a CSS class now: \`selectedClassName\`. ${guide("v4x--v500")}`],
  ["removalFilterId", `the erase effect is a CSS class now: \`deletingClassName\`. ${guide("v4x--v500")}`],
  ...["applyToStroke", "applyToShape", "applyToEdge", "applyOnText", "applyOnMath"].map((name) => [
    name,
    `a custom transform manager implements \`applyThroughUtil(symbol, matrix)\` only. ${guide("a-custom-transform-manager-implements-one-method-not-five")}`,
  ]),
])

/** Exports that still exist but whose use needs a look. */
export const MARKED_EXPORTS = new Map([
  [
    "MathDiagnosticMessages",
    `maps a code to its severity only: read the text with \`getMathDiagnosticMessage(code, i18n?)\`. ${CHANGELOG_5_1}#ui-translations`,
  ],
])

/** Specific advice for some exports that are gone. */
export const REMOVED_EXPORTS = new Map([
  [
    "SELECTION_MARGIN",
    `\`SELECTION_MARGIN\` was split: \`SELECTION_PADDING\`, \`HIT_TOLERANCE\`, \`DUPLICATE_OFFSET\` or \`TESSELLATION_SEGMENT_LENGTH\`. ${guide("selection_margin-is-split-by-meaning")}`,
  ],
  [
    "TRotation",
    `\`TRotation\` is gone: a symbol's position is the matrix in \`transform\`. ${guide("a-symbol-carries-where-it-sits-as-a-matrix")}`,
  ],
])

/** What no tool can find in your code: printed at the end of every run. */
export const MANUAL_CHECKS = [
  `Symbols read from \`canvas.model\` are frozen: change one through \`draftSymbol(id)\` → \`commitSymbol(draft)\`. ${guide("the-document-is-immutable-symbols-you-read-are-frozen")}`,
  `\`bounds\`, \`vertices\`, \`snapPoints\`, \`edges\` of strokes, shapes and edges: read them with \`SymbolGeometry\`. ${guide("geometry-is-computed-not-stored")}`,
  `A decorator's \`bounds\` is \`targetBounds\`. ${guide("a-decorators-box-is-renamed-for-where-it-comes-from")}`,
  `\`TPointer.t\` is \`dt\` (ms since the stroke began) and \`TStroke.length\` is gone. ${guide("v4x--v500")}`,
  `A stroke, shape or edge is a bare \`<path>\`: selectors such as \`#<id> path\` no longer match. ${guide("a-stroke-shape-or-edge-is-drawn-as-a-bare-path")}`,
  `History changes are \`{ before, after }\` pairs built with \`appendUpdated\`. ${guide("history-one-form-for-every-change")}`,
  `The math solver works in radians by default: set \`"angle-unit": "deg"\` to keep degrees. ${guide("the-math-solver-defaults-to-radians")}`,
  "The `join` and `insert` gestures are off by default since 4.0: turn them on in the `gestures` configuration if you use them.",
]
