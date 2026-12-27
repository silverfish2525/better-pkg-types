export type DataLastArguments<Input, Parameters extends readonly unknown[]> =
  | Parameters
  | readonly [Input, ...Parameters];

export const applyDataLast = <Input, Parameters extends readonly unknown[], Output>(
  args: DataLastArguments<Input, Parameters>,
  arity: Parameters["length"],
  change: (input: Input, ...parameters: Parameters) => Output
): Output | ((input: Input) => Output) => {
  const isDataLast = (received: DataLastArguments<Input, Parameters>): received is Parameters =>
    received.length === arity;

  if (isDataLast(args)) {
    return (input) => change(input, ...args);
  }

  const [input, ...parameters] = args;

  return change(input, ...parameters);
};
