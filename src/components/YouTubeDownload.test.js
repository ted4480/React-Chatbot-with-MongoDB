import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import YouTubeDownload from './YouTubeDownload';

// Mock fetch
beforeEach(() => {
  global.fetch = jest.fn();
  global.URL.createObjectURL = jest.fn(() => 'blob:mock');
  global.URL.revokeObjectURL = jest.fn();
});

afterEach(() => jest.resetAllMocks());

describe('YouTubeDownload', () => {
  test('renders form elements', () => {
    render(<YouTubeDownload />);
    expect(screen.getByPlaceholderText(/youtube.com\/@veritasium/i)).toBeInTheDocument();
    expect(screen.getByDisplayValue('10')).toBeInTheDocument();
    expect(screen.getByText(/Download Channel Data/i)).toBeInTheDocument();
  });

  test('shows error when URL is empty and download clicked', async () => {
    render(<YouTubeDownload />);
    const btn = screen.getByText(/Download Channel Data/i);
    fireEvent.click(btn);
    await waitFor(() => {
      expect(screen.getByText(/Please enter a YouTube channel URL/i)).toBeInTheDocument();
    });
  });

  test('maxVideos is capped at 100', () => {
    render(<YouTubeDownload />);
    const input = screen.getByDisplayValue('10');
    fireEvent.change(input, { target: { value: '500' } });
    expect(input.value).toBe('100');
  });

  test('maxVideos minimum is 1', () => {
    render(<YouTubeDownload />);
    const input = screen.getByDisplayValue('10');
    fireEvent.change(input, { target: { value: '0' } });
    expect(input.value).toBe('1');
  });

  test('download button enables when URL entered', () => {
    render(<YouTubeDownload />);
    const urlInput = screen.getByPlaceholderText(/youtube.com\/@veritasium/i);
    fireEvent.change(urlInput, { target: { value: 'https://www.youtube.com/@veritasium' } });
    const btn = screen.getByText(/Download Channel Data/i);
    expect(btn).not.toBeDisabled();
  });
});
