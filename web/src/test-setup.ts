// jsdom has no scrollIntoView; the mock-interview chat calls it after each message.
Element.prototype.scrollIntoView = () => {};
