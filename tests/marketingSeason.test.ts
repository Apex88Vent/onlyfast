import test from 'node:test';
import assert from 'node:assert/strict';
import { marketing, campaignAt, verifiedProtection, channelUrl, videoId } from '../src/pages/marketingConfig.ts';

const cutoff = Date.UTC(2027, 0, 2, 8);
const id = 'AbC1-234_56';
const withVideo = { ...marketing, video: { ...marketing.video, urlOrId: id } };

const eligibilityEnd = Date.UTC(2027, 0, 1, 8);

test('only the verified flag combination permits a future price promise', () => {
  for (const inputs of [[undefined, undefined], ['true', 'true'], [undefined, 'verified'], ['true', 'pending']]) {
    assert.equal(verifiedProtection(...inputs), false);
  }
  assert.equal(verifiedProtection('true', 'verified'), true);
  const current = campaignAt(eligibilityEnd - 1, false);
  assert.equal(current.offer, marketing.pro.current);
  assert.doesNotMatch(JSON.stringify(current.offer), /forever|disabled|pending|lock in/i);
  assert.equal(current.nextChange, eligibilityEnd);
  const offer = campaignAt(eligibilityEnd - 1, true).offer;
  assert.equal(offer, marketing.pro);
  assert.equal(offer?.price, '$5/month. Forever.');
  assert.equal(offer?.description, 'Join Pro before January 1 and keep your rate.');
  assert.equal(offer && 'trackTrace' in offer ? offer.trackTrace : '', 'Includes Track Trace when released.');
  assert.match(offer?.terms ?? '', /Pacific.*qualifying subscription/);
});

test('new qualification ends January 1, Christmas ends January 2 and protection has no sunset', () => {
  const jan1 = campaignAt(eligibilityEnd, true, withVideo);
  assert.equal(jan1.festive, true);
  assert.equal(jan1.accepting, false);
  assert.equal(jan1.existingOnly, true);
  assert.equal(jan1.nextChange, cutoff);
  assert.equal(jan1.offer, marketing.pro.existing);
  assert.equal(jan1.video, id);
  assert.equal(campaignAt(eligibilityEnd, false).offer, marketing.pro.seasonalDownload);
  assert.equal(campaignAt(cutoff, false).offer, null);
  const jan2 = campaignAt(cutoff, true, withVideo);
  assert.equal(jan2.festive, false);
  assert.equal(jan2.video, null);
  assert.equal(jan2.offer, marketing.pro.existing);
  assert.equal(campaignAt(Date.UTC(2030, 1, 1), true).offer, marketing.pro.existing);
  for (const verified of [true, false]) {
    assert.equal(campaignAt(eligibilityEnd - 1, verified, { ...marketing, pro: { ...marketing.pro, enabled: false } }).offer, null);
  }
});

test('seasonal visuals, promo and video have independent switches', () => {
  const off = { ...withVideo, christmas: { ...marketing.christmas, enabled: false } };
  assert.equal(campaignAt(cutoff - 1, true, off).festive, false);
  assert.equal(campaignAt(cutoff - 1, true, off).video, id);
  assert.equal(campaignAt(cutoff - 1, true, off).offer, marketing.pro.existing);
  const video = { ...withVideo.video, expiresAt: '2027-01-07T00:00:00-08:00' };
  assert.equal(campaignAt(cutoff, false, { ...marketing, video }).video, id);
  assert.equal(campaignAt(cutoff, false, { ...marketing, video: { ...video, enabled: false } }).video, null);
  assert.equal(campaignAt(cutoff, false, { ...marketing, video: { ...video, expiresAt: null } }).video, id);
});

test('only valid YouTube IDs and trusted URLs can make a player or channel link', () => {
  assert.equal(campaignAt(eligibilityEnd - 1, false).video, '0cSKM5S743g');
  for (const input of [id, 'https://www.youtube.com/watch?v=' + id + '&t=5',
    'https://youtu.be/' + id + '?si=x', 'https://youtube.com/shorts/' + id,
    'https://www.youtube-nocookie.com/embed/' + id]) assert.equal(videoId(input), id);
  for (const input of ['', 'bad-id', 'https://example.org/watch?v=' + id,
    'https://youtube.com.example.org/embed/' + id, 'javascript:alert(0)']) assert.equal(videoId(input), null);
  assert.equal(channelUrl(''), null);
  assert.equal(channelUrl('https://www.youtube.com/@OnlyFast'), 'https://www.youtube.com/@OnlyFast');
  assert.equal(channelUrl('https://youtube.com/watch?v=' + id), null);
});
