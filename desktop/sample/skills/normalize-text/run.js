async function run(input) {
  if(typeof input !== 'string') throw Error('Expected a JSON string');
  return input.trim().replace(/\s+/gu,' ');
}
