import { PenMenuAction } from "@/iink"

import { asCanvas, createCanvasMock } from "../../__mocks__/createCanvasMock"

describe("PenMenuAction.ts", () => {
  afterEach(() => {
    document.body.innerHTML = ""
  })

  const predictCheckbox = (wrapper: HTMLElement) =>
    wrapper.querySelector<HTMLInputElement>("#ms-menu-action-pen-predict-input")

  test("should build a predicted ink checkbox, unchecked by default", () => {
    const canvas = createCanvasMock()
    const item = new PenMenuAction(asCanvas(canvas))

    const checkbox = predictCheckbox(item.getElement())

    expect(checkbox).toBeTruthy()
    expect(checkbox?.checked).toBe(false)
  })

  test("should omit the predicted ink checkbox when disabled via itemsConfig", () => {
    const canvas = createCanvasMock()
    const item = new PenMenuAction(asCanvas(canvas), "ms-menu-action", { predict: false })

    expect(predictCheckbox(item.getElement())).toBeNull()
  })

  test("should toggle configuration.grabber.predictInk from the checkbox", () => {
    const canvas = createCanvasMock()
    const item = new PenMenuAction(asCanvas(canvas))
    const wrapper = item.getElement()
    document.body.appendChild(wrapper)
    const checkbox = predictCheckbox(wrapper)!

    checkbox.checked = true
    checkbox.dispatchEvent(new Event("change", { bubbles: true }))

    expect(canvas.configuration.grabber.predictInk).toBe(true)
  })
})
