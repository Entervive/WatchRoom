import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractSearchResults,
  extractYtInitialData,
  parseDurationText,
} from './youtubeSearch.ts';

test('parseDurationText converts mm:ss, hh:mm:ss, and LIVE strings', () => {
  assert.equal(parseDurationText('7:45'), 465);
  assert.equal(parseDurationText('1:02:10'), 3730);
  assert.equal(parseDurationText('LIVE'), 0);
  assert.equal(parseDurationText(''), 0);
});

test('extractYtInitialData parses embedded JSON script payload safely', () => {
  const sampleHtml = `<html><head><script>var ytInitialData = {"hello":"world","nested":{"a":"}not-a-brace"}};</script></head></html>`;
  const parsed = extractYtInitialData(sampleHtml) as { hello: string; nested: { a: string } };
  assert.equal(parsed.hello, 'world');
  assert.equal(parsed.nested.a, '}not-a-brace');
});

test('extractSearchResults extracts valid video items and skips malformed ones', () => {
  const mockData = {
    contents: {
      twoColumnSearchResultsRenderer: {
        primaryContents: {
          sectionListRenderer: {
            contents: [
              {
                itemSectionRenderer: {
                  contents: [
                    {
                      videoRenderer: {
                        videoId: 'WhWc3b3KhnY',
                        title: { runs: [{ text: 'Spring - Blender Open Movie' }] },
                        ownerText: { runs: [{ text: 'Blender Studio' }] },
                        lengthText: { simpleText: '7:45' },
                        shortViewCountText: { simpleText: '2.1M views' },
                      },
                    },
                    {
                      videoRenderer: {
                        videoId: 'invalid-id',
                        title: { runs: [{ text: 'Should Skip' }] },
                      },
                    },
                  ],
                },
              },
            ],
          },
        },
      },
    },
  };

  const results = extractSearchResults(mockData, 10);
  assert.equal(results.length, 1);
  assert.equal(results[0].videoId, 'WhWc3b3KhnY');
  assert.equal(results[0].title, 'Spring - Blender Open Movie');
  assert.equal(results[0].author, 'Blender Studio');
  assert.equal(results[0].duration, 465);
  assert.equal(results[0].durationText, '7:45');
});
