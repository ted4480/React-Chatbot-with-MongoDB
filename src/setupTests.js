// jest-dom adds custom jest matchers for asserting on DOM nodes.
import '@testing-library/jest-dom';

// JSDOM doesn't implement scrollIntoView
Element.prototype.scrollIntoView = jest.fn();
