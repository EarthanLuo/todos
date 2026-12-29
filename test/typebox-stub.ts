// Command tests register the tool but do not validate or execute its schema.
const schema = () => ({});
export const Type = { Object: schema, Array: schema, String: schema, Number: schema, Optional: schema };
