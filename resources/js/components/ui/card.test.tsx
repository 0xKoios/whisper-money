import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { Card } from './card';

it('draws nothing but what it is given', () => {
    render(<Card data-testid="card">Balance</Card>);

    expect(screen.getByTestId('card').innerHTML).toBe('Balance');
});
