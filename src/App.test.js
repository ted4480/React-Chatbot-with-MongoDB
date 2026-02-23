import { render, screen } from '@testing-library/react';
import App from './App';

test('renders YouTube AI Assistant auth screen when not logged in', () => {
  render(<App />);
  expect(screen.getByText(/YouTube AI Assistant/i)).toBeInTheDocument();
  expect(screen.getByPlaceholderText('Username')).toBeInTheDocument();
});
