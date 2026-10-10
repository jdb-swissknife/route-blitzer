import assert from 'node:assert/strict';
import {test} from 'node:test';
import {normalizeVisitEmail} from '../../../lib/visit-email';
for(const value of [undefined,null,'','  ','\t\n']) test(`Optional empty email normalizes to null: ${JSON.stringify(value)}`,()=>assert.equal(normalizeVisitEmail(value),null));
for(const value of ['homeowner@example.com','Home.Owner+solar@Example.COM',"o'connor@example.co.uk",'owner@sub-domain.example.com','a@b.co']) test(`Email case and plus addressing remain literal: ${value}`,()=>assert.equal(normalizeVisitEmail(' '+value+' '),value));
for(const value of ['homeowner','a@','@example.com','a@@example.com','a b@example.com','a@example','a..b@example.com','.a@example.com','a.@example.com','a@-example.com','a@example-.com','a@example..com','a@'+('x'.repeat(64))+'.com',('a'.repeat(65))+'@example.com','a\nb@example.com','a@example.com\r\nBcc:x@example.com',{},[],123,true,'<a@example.com>','Name <a@example.com>','a@'+Array(5).fill('x'.repeat(60)).join('.')]) test(`Invalid email is rejected without repairing input: ${JSON.stringify(value)}`,()=>assert.throws(()=>normalizeVisitEmail(value),/valid homeowner email/));
