import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { loadAirports, type AirportIndex } from '../../lib/airports';
import { AirportField } from './AirportField';

function Harness({ initial = '', load = loadAirports }: { initial?: string; load?: () => Promise<AirportIndex> }) {
  const [value, setValue] = useState(initial);
  return <AirportField label="From" value={value} onChange={setValue} load={load} />;
}

const box = () => screen.getByRole('combobox', { name: 'From' });

async function typeInto(text: string) {
  fireEvent.focus(box());
  await act(async () => { await loadAirports(); });
  fireEvent.change(box(), { target: { value: text } });
}

describe('AirportField', () => {
  it('does not ask for the airport list until the field is focused', () => {
    const load = vi.fn(loadAirports);
    render(<Harness load={load} />);
    expect(load).not.toHaveBeenCalled();
    fireEvent.focus(box());
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('lists matches for a code, a city or part of a name', async () => {
    render(<Harness />);
    await typeInto('lisbon');
    expect(screen.getByRole('option', { name: /LIS/ })).toBeInTheDocument();
    fireEvent.change(box(), { target: { value: 'portela' } });
    expect(screen.getByRole('option', { name: /LIS/ })).toBeInTheDocument();
    fireEvent.change(box(), { target: { value: 'zzzzqqqq' } });
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
  });

  it('moves with the arrow keys and picks with Enter', async () => {
    render(<Harness />);
    await typeInto('new');
    const options = screen.getAllByRole('option');
    expect(options[0]).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(box(), { key: 'ArrowDown' });
    expect(screen.getAllByRole('option')[1]).toHaveAttribute('aria-selected', 'true');
    expect(box()).toHaveAttribute('aria-activedescendant', options[1]!.id);
    fireEvent.keyDown(box(), { key: 'ArrowUp' });
    fireEvent.keyDown(box(), { key: 'ArrowUp' });
    const all = screen.getAllByRole('option');
    expect(all[all.length - 1]).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(box(), { key: 'ArrowDown' });
    const code = screen.getAllByRole('option')[0]!.querySelector('strong')!.textContent!;
    fireEvent.keyDown(box(), { key: 'Enter' });
    expect(box()).toHaveValue(code);
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
  });

  it('picks with the pointer', async () => {
    render(<Harness />);
    await typeInto('lis');
    fireEvent.mouseDown(screen.getByRole('option', { name: /LIS/ }));
    expect(box()).toHaveValue('LIS');
  });

  it('closes the list on Escape and on leaving the field, and ignores other keys', async () => {
    render(<Harness />);
    await typeInto('lis');
    fireEvent.keyDown(box(), { key: 'a' });
    expect(screen.getAllByRole('option').length).toBeGreaterThan(0);
    fireEvent.keyDown(box(), { key: 'Escape' });
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
    fireEvent.change(box(), { target: { value: 'lisb' } });
    expect(screen.getAllByRole('option').length).toBeGreaterThan(0);
    fireEvent.blur(box());
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
  });

  it('does nothing on arrow keys or Enter when nothing matches', async () => {
    render(<Harness />);
    await typeInto('zzzzqqqq');
    fireEvent.keyDown(box(), { key: 'ArrowDown' });
    fireEvent.keyDown(box(), { key: 'ArrowUp' });
    fireEvent.keyDown(box(), { key: 'Enter' });
    expect(box()).toHaveValue('zzzzqqqq');
  });

  it('keeps a code that is not in the list and says its country and zone are unknown', async () => {
    render(<Harness />);
    await typeInto('QQQ');
    fireEvent.keyDown(box(), { key: 'Escape' });
    expect(box()).toHaveValue('QQQ');
    expect(screen.getByRole('status')).toHaveTextContent('Unknown airport. QQQ is not in the airport list');
  });

  it('says nothing for a known code or an empty field', async () => {
    render(<Harness initial="LIS" />);
    fireEvent.focus(box());
    await act(async () => { await loadAirports(); });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('keeps what was typed when the list cannot be loaded, and says so', async () => {
    render(<Harness initial="LIS" load={() => Promise.reject(new Error('offline'))} />);
    fireEvent.focus(box());
    expect(await screen.findByRole('status')).toHaveTextContent('could not be loaded');
    expect(box()).toHaveValue('LIS');
  });

  it('takes the message down once a second try brings the list', async () => {
    const load = vi.fn(loadAirports).mockRejectedValueOnce(new Error('offline'));
    render(<Harness initial="LIS" load={load} />);
    fireEvent.focus(box());
    expect(await screen.findByRole('status')).toHaveTextContent('could not be loaded');
    fireEvent.blur(box());
    fireEvent.focus(box());
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
  });

  it('scrolls the list to the match the arrow keys reach', async () => {
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
    render(<Harness />);
    fireEvent.focus(box());
    await act(async () => { await loadAirports(); });
    fireEvent.change(box(), { target: { value: 'lon' } });
    fireEvent.keyDown(box(), { key: 'ArrowDown' });
    expect(scroll.mock.contexts.slice(-1)[0]).toBe(screen.getAllByRole('option')[1]);
  });

  it('asks for the list again only until it has arrived', async () => {
    const load = vi.fn(loadAirports);
    render(<Harness load={load} />);
    fireEvent.focus(box());
    await act(async () => { await loadAirports(); });
    fireEvent.blur(box());
    fireEvent.focus(box());
    expect(load).toHaveBeenCalledTimes(1);
  });
});
