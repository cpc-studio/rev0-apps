-- Previews kept with Gmail's codes, as words: &amp; last, or a code somebody wrote about would be
-- read as one.
UPDATE thread SET snippet = replace(replace(replace(replace(replace(replace(replace(snippet,
  '&#39;', ''''), '&#x27;', ''''), '&quot;', '"'), '&lt;', '<'), '&gt;', '>'), '&nbsp;', char(160)), '&amp;', '&')
WHERE snippet LIKE '%&%;%';
