import {
  type Gesture,
  hold,
  type Lifted,
  lift,
  type Moved,
  move,
  press,
} from "./gesture";

describe("a press on the dock at the bottom of the left edge", () => {
  let gesture: Gesture;

  beforeEach(() => {
    gesture = press(
      { edge: "left", at: 760, spin: -1 },
      { x: 40, y: 800, t: 0 },
    );
  });

  describe("when it lifts without moving", () => {
    let lifted: Lifted;

    beforeEach(() => {
      lifted = lift(gesture, { x: 42, y: 801, t: 120 });
    });

    it("should be a tap", () => {
      expect(lifted).toEqual({ kind: "tap" });
    });
  });

  describe("when it rests still long enough to hold", () => {
    beforeEach(() => {
      gesture = hold(gesture);
    });

    it("should trace the fan", () => {
      expect(gesture.mode).toBe("trace");
    });

    describe("and then sweeps far up and into the screen", () => {
      let moved: Moved;

      beforeEach(() => {
        moved = move(gesture, { x: 220, y: 600, t: 600 });
      });

      it("should neither spin nor pull the dial: the fan has the thumb", () => {
        expect(moved).toEqual({ gesture, open: false, step: 0, pull: 0 });
      });
    });

    describe("and then lifts, wherever it is", () => {
      it("should end the trace, for the fan to pick", () => {
        expect(lift(gesture, { x: 300, y: 500, t: 900 })).toEqual({
          kind: "trace",
        });
      });
    });
  });

  describe("when it already spins before the hold is due", () => {
    it("should keep spinning: a moving thumb never opens the fan", () => {
      const spinning = move(gesture, { x: 40, y: 780, t: 100 }).gesture;
      expect(spinning.mode).toBe("spin");
      expect(hold(spinning)).toBe(spinning);
    });
  });

  describe("when it moves 6px", () => {
    let moved: Moved;

    beforeEach(() => {
      moved = move(gesture, { x: 40, y: 794, t: 16 });
    });

    it("should not yet open the ring", () => {
      expect(moved.open).toBe(false);
    });
  });

  describe("when its first 10px go mostly up", () => {
    let moved: Moved;

    beforeEach(() => {
      moved = move(gesture, { x: 44, y: 788, t: 16 });
    });

    it("should open the ring to spin it", () => {
      expect(moved.open).toBe(true);
    });

    it("should not step before a whole detent", () => {
      expect(moved.step).toBe(0);
    });

    describe("when it goes on up to 60px", () => {
      let next: Moved;

      beforeEach(() => {
        next = move(moved.gesture, { x: 45, y: 740, t: 120 });
      });

      it("should step two detents away from the edge", () => {
        expect(next.step).toBe(2);
      });

      it("should not open the ring again", () => {
        expect(next.open).toBe(false);
      });

      describe("when it comes back down 30px", () => {
        let back: Moved;

        beforeEach(() => {
          back = move(next.gesture, { x: 45, y: 770, t: 600 });
        });

        it("should step one detent back", () => {
          expect(back.step).toBe(-1);
        });
      });

      describe("when it lifts slowly", () => {
        let lifted: Lifted;

        beforeEach(() => {
          const still = move(next.gesture, { x: 45, y: 740, t: 400 });
          lifted = lift(still.gesture, { x: 45, y: 740, t: 420 });
        });

        it("should choose what it landed on, with no coast", () => {
          expect(lifted).toEqual({ kind: "choose" });
        });
      });

      describe("when it lifts flicking on up", () => {
        let lifted: Lifted;

        beforeEach(() => {
          const quick = move(next.gesture, { x: 45, y: 700, t: 150 });
          const quicker = move(quick.gesture, { x: 45, y: 660, t: 180 });
          lifted = lift(quicker.gesture, { x: 45, y: 660, t: 180 });
        });

        it("should coast", () => {
          expect(lifted.kind).toBe("coast");
        });

        it("should coast three detents", () => {
          expect(lifted.kind === "coast" && lifted.delta).toBe(3);
        });
      });
    });

    describe("when it lifts before a whole detent", () => {
      let lifted: Lifted;

      beforeEach(() => {
        lifted = lift(moved.gesture, { x: 44, y: 788, t: 400 });
      });

      it("should close the ring, choosing nothing", () => {
        expect(lifted).toEqual({ kind: "close" });
      });
    });
  });

  it("starts tracing on an inward stroke without waiting for a hold", () => {
    const trace = move(gesture, { x: 52, y: 797, t: 16 }).gesture;
    expect(trace.mode).toBe("trace");
    expect(
      lift(move(trace, { x: 180, y: 645, t: 70 }).gesture, {
        x: 100,
        y: 746,
        t: 90,
      }),
    ).toEqual({ kind: "trace" });
  });
  describe("when the grip is dragged into the screen", () => {
    let moved: Moved;

    beforeEach(() => {
      moved = move(press(gesture.dock, gesture.start, "grip"), {
        x: 52,
        y: 797,
        t: 16,
      });
    });

    it("should not open the ring", () => {
      expect(moved.open).toBe(false);
    });

    it("should pull the dock 12px inward", () => {
      expect(moved.pull).toBe(12);
    });

    describe("when it pulls past 48px and lifts", () => {
      let lifted: Lifted;

      beforeEach(() => {
        const far = move(moved.gesture, { x: 100, y: 790, t: 200 });
        lifted = lift(far.gesture, { x: 100, y: 790, t: 220 });
      });

      it("should undock", () => {
        expect(lifted).toEqual({ kind: "undock" });
      });
    });

    describe("when it lifts at 30px", () => {
      let lifted: Lifted;

      beforeEach(() => {
        const near = move(moved.gesture, { x: 70, y: 790, t: 200 });
        lifted = lift(near.gesture, { x: 70, y: 790, t: 220 });
      });

      it("should spring back", () => {
        expect(lifted).toEqual({ kind: "spring" });
      });
    });

    describe("when it then goes up", () => {
      let later: Moved;

      beforeEach(() => {
        later = move(moved.gesture, { x: 52, y: 700, t: 200 });
      });

      it("should keep pulling, never spinning", () => {
        expect(later.step).toBe(0);
      });
    });
  });
});

describe("a press on the dock at the top of the right edge", () => {
  let gesture: Gesture;

  beforeEach(() => {
    gesture = press({ edge: "right", at: 0, spin: 1 }, { x: 360, y: 30, t: 0 });
  });

  describe("when it goes 60px down", () => {
    let moved: Moved;

    beforeEach(() => {
      const begun = move(gesture, { x: 360, y: 45, t: 16 });
      moved = move(begun.gesture, { x: 360, y: 90, t: 200 });
    });

    it("should step two detents, since down is away from its edge", () => {
      expect(moved.step).toBe(2);
    });
  });

  describe("when it pulls 20px left, into the screen", () => {
    let moved: Moved;

    beforeEach(() => {
      moved = move(press(gesture.dock, gesture.start, "grip"), {
        x: 340,
        y: 32,
        t: 16,
      });
    });

    it("should pull the dock 20px inward", () => {
      expect(moved.pull).toBe(20);
    });
  });

  describe("when it pushes right, against its edge", () => {
    let moved: Moved;

    beforeEach(() => {
      moved = move(gesture, { x: 380, y: 32, t: 16 });
    });

    it("should not pull", () => {
      expect(moved.pull).toBe(0);
    });
  });
});
