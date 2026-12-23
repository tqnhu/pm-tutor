import { configure } from "@testing-library/react";
import { beforeEach } from "vitest";
import { setScreen } from "./test-screen";

// jsdom has no scrollIntoView; the mock-interview chat calls it after each message.
Element.prototype.scrollIntoView = () => {};
// findBy* waits 1000ms by default. On a busy machine (dev servers, parallel test files) the first render in a file
// can take longer than that, which made tests fail at ~1000ms without any real bug. Passing tests are not slowed.
configure({ asyncUtilTimeout: 4000 });

// Tests run as a phone unless they call setScreen("desktop"). jsdom would otherwise report a 1024px desktop.
beforeEach(() => setScreen("phone"));
