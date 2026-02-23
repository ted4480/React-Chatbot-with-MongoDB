import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import Auth from './Auth';

jest.mock('../services/mongoApi', () => ({
  createUser: jest.fn().mockResolvedValue(undefined),
  findUser: jest.fn().mockResolvedValue({ username: 'testuser', firstName: 'John', lastName: 'Doe' }),
}));

const { findUser } = require('../services/mongoApi');


describe('Auth', () => {
  test('renders login form by default', () => {
    render(<Auth onLogin={() => {}} />);
    expect(screen.getByPlaceholderText('Username')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Password')).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('First Name')).not.toBeInTheDocument();
  });

  test('shows first/last name fields in create mode', () => {
    render(<Auth onLogin={() => {}} />);
    fireEvent.click(screen.getByText(/Create an account/i));
    expect(screen.getByPlaceholderText('First Name')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Last Name')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Email')).toBeInTheDocument();
  });

  test('calls onLogin with username, firstName, lastName on success', async () => {
    findUser.mockResolvedValueOnce({ username: 'testuser', firstName: 'John', lastName: 'Doe' });
    const onLogin = jest.fn();
    render(<Auth onLogin={onLogin} />);
    fireEvent.change(screen.getByPlaceholderText('Username'), { target: { value: 'testuser' } });
    fireEvent.change(screen.getByPlaceholderText('Password'), { target: { value: 'password' } });
    fireEvent.click(screen.getByText('Log in'));
    await waitFor(() => {
      expect(onLogin).toHaveBeenCalledWith('testuser', 'John', 'Doe');
    });
  });

  test('shows validation error if first/last name missing on create', async () => {
    render(<Auth onLogin={() => {}} />);
    fireEvent.click(screen.getByText(/Create an account/i));
    fireEvent.change(screen.getByPlaceholderText('Username'), { target: { value: 'newuser' } });
    fireEvent.change(screen.getByPlaceholderText('Email'), { target: { value: 'a@b.com' } });
    fireEvent.change(screen.getByPlaceholderText('Password'), { target: { value: 'pass' } });
    // Don't fill first/last name
    fireEvent.click(screen.getByText('Create account'));
    await waitFor(() => {
      expect(screen.getByText(/First and last name are required/i)).toBeInTheDocument();
    });
  });
});
