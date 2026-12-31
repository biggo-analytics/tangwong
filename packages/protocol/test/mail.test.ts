import * as v from 'valibot';
import { expect, it } from 'vitest';
import {
  isMailTopic,
  MAIL_ADDRESS_MAX,
  MAIL_DEFAULT,
  MAIL_TOPIC_TEXT,
  MAIL_TOPICS,
  MailAddressSchema,
  MailChoiceSchema,
  MailCodeSchema,
} from '../src/mail';

const address = (typed: string) => v.safeParse(MailAddressSchema, { address: typed });
const choice = (typed: unknown) => v.is(MailChoiceSchema, typed);

it('gives every topic a name, a hint and a default', () => {
  expect(Object.keys(MAIL_DEFAULT)).toEqual([...MAIL_TOPICS]);
  expect(Object.keys(MAIL_TOPIC_TEXT)).toEqual([...MAIL_TOPICS]);
  for (const topic of MAIL_TOPICS) {
    // the name of a topic is a part of the link that stops it
    expect(topic).toMatch(/^[a-z]{1,16}$/);
    expect(MAIL_TOPIC_TEXT[topic].every((text) => text.length > 0)).toBe(true);
    expect(isMailTopic(topic)).toBe(true);
  }
  expect(['', 'account', 'constructor', 'House'].some(isMailTopic)).toBe(false);
});

it('takes an address as people type it, and nothing that is not one', () => {
  for (const good of ['a@example.test', 'First.Last+house@mail.example.test'])
    expect(address(`  ${good} `)).toMatchObject({ success: true, output: { address: good } });
  const long = `${'a'.repeat(MAIL_ADDRESS_MAX - 12)}@example.test`;
  for (const bad of [
    '',
    'example.test',
    'a@b@example.test',
    'a b@example.test',
    'a@example.test\nBcc: b@example.test',
    'a@example.test,b@example.test',
    'Name <a@example.test>',
    long,
  ])
    expect(address(bad), bad).toMatchObject({ success: false, issues: [{ message: 'bad_address' }] });
});

it('takes a code of six digits', () => {
  expect(v.parse(MailCodeSchema, { code: ' 012345 ' })).toEqual({ code: '012345' });
  for (const bad of ['12345', '1234567', '12 456', '๑๒๓๔๕๖', '-12345'])
    expect(v.is(MailCodeSchema, { code: bad }), bad).toBe(false);
});

it('switches known topics and one house at a time', () => {
  expect(choice({})).toBe(true);
  expect(choice({ topics: { report: false } })).toBe(true);
  expect(choice({ house: { id: 'abcdefghij', on: false } })).toBe(true);
  for (const bad of [
    { topics: { account: false } },
    { topics: { house: 1 } },
    { house: { id: '../other', on: true } },
    { house: { id: 'abcdefghij' } },
    { address: 'a@example.test' },
  ])
    expect(choice(bad), JSON.stringify(bad)).toBe(false);
});
