const TEXT_FIELD_TAGS = ["INPUT", "TEXTAREA"]

function isEditable(element: Element): boolean {
  const editable = element.getAttribute("contenteditable")
  return editable !== null && editable.toLowerCase() !== "false"
}

/**
 * Whether a keyboard event comes from an element the user types in: a text field, or anywhere in a
 * `contenteditable` element. Reads the event's path rather than its target, which outside a web
 * component is the component itself and not the field inside it.
 * @group DOM
 */
export function isTypedIn(event: KeyboardEvent): boolean {
  return event
    .composedPath()
    .some((node) => node instanceof Element && (TEXT_FIELD_TAGS.includes(node.tagName) || isEditable(node)))
}
