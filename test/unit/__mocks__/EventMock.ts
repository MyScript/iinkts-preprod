type EventMockProps = {
  clientX: number
  clientY: number
  pressure: number
  pointerType: string
  pointerId?: number
  coalescedEvents?: EventMock[]
  /** What `getPredictedEvents()` returns; a browser that predicts nothing returns an empty list. */
  predictedEvents?: EventMock[]
  /** Milliseconds since the page's time origin, as a real PointerEvent reports it. */
  timeStamp?: number
}

type CompleteEventMockProps = EventMockProps & {
  button: number
  buttons: number
}

type TouchListFake = { clientX: number; clientY: number }[]

type EventChangeFakeProps = {
  target: EventTarget
}

export class EventMock extends Event {
  clientX: number
  clientY: number
  pressure: number
  pointerType: string
  button: number
  buttons: number
  pointerId: number
  coalescedEvents?: EventMock[]
  predictedEvents?: EventMock[]
  constructor(type: string, props: CompleteEventMockProps) {
    super(type, props as EventInit)
    this.clientX = props.clientX
    this.clientY = props.clientY
    this.pointerType = props.pointerType
    this.pressure = props.pressure
    this.button = props.button
    this.buttons = props.buttons
    // One pointer unless told otherwise: the grabber only follows the one that opened the gesture
    this.pointerId = props.pointerId ?? 1
    this.coalescedEvents = props.coalescedEvents
    this.predictedEvents = props.predictedEvents
    if (props.timeStamp !== undefined) {
      // `Event.timeStamp` is a prototype getter, so an own data property is what shadows it.
      Object.defineProperty(this, "timeStamp", { value: props.timeStamp, configurable: true })
    }
  }

  getCoalescedEvents(): EventMock[] {
    return this.coalescedEvents ?? [this]
  }

  getPredictedEvents(): EventMock[] {
    return this.predictedEvents ?? []
  }
}

export class LeftClickEventMock extends EventMock {
  constructor(type: string, props: EventMockProps) {
    super(type, {
      ...props,
      button: 0,
      buttons: 1,
    })
  }
}

export class ContextMenuEventMock extends EventMock {
  constructor(props: EventMockProps) {
    super("contextmenu", {
      ...props,
      button: 2,
      buttons: 2,
    })
  }
}

export class RightClickEventMock extends EventMock {
  constructor(type: string, props: EventMockProps) {
    super(type, {
      ...props,
      button: 1,
      buttons: 1,
    })
  }
}

export class TouchEventMock extends EventMock {
  changedTouches: TouchListFake
  constructor(type: string, props: EventMockProps) {
    super(type, {
      ...props,
      button: 0,
      buttons: 1,
    })
    this.changedTouches = [
      {
        clientX: props.clientX,
        clientY: props.clientY,
      },
    ]
  }
}

export class DoubleTouchEventMock extends EventMock {
  changedTouches: TouchListFake
  constructor(type: string, props: EventMockProps) {
    super(type, {
      ...props,
      button: 0,
      buttons: 2,
    })
    this.changedTouches = [
      {
        clientX: props.clientX,
        clientY: props.clientY,
      },
    ]
  }
}
export class ChangeEventMock extends Event {
  constructor(props: EventChangeFakeProps) {
    super("change", props as EventInit)
  }
}
