let id = 0;
export const randomID = () => String(++id);

export function document(data) {
  return {
    id: randomID(), _source: data, ...data,
    getFlag(scope, key) { return this.flags?.[scope]?.[key]; },
    setFlag(scope, key, value) { return this.update({[`flags.${scope}.${key}`]: value}); },
    async update(changes) {
      for (const [path, value] of Object.entries(changes)) {
        const keys = path.split("."), key = keys.pop();
        const parent = keys.reduce((obj, k) => obj[k] ??= {}, this);
        if (key.startsWith("-=")) delete parent[key.slice(2)];
        else parent[key] = value;
      }
    }
  };
}
