export type TodoStatus = "pending" | "in_progress" | "completed";
export type TodoActionName =
	| "list"
	| "add"
	| "start"
	| "update"
	| "toggle"
	| "clear"
	| "advance"
	| "update_many";

export interface Todo {
	id: number;
	text: string;
	status: TodoStatus;
	activeForm?: string;
}

export interface TodoState {
	todos: Todo[];
	nextId: number;
}

export interface TodoUpdate {
	id: number;
	status: TodoStatus | "done";
	activeForm?: string;
}

export interface TodoParams {
	action: TodoActionName;
	text?: string;
	id?: number;
	status?: TodoStatus | "done";
	activeForm?: string;
	complete?: number;
	start?: number;
	updates?: TodoUpdate[];
}

export interface TodoActionResult {
	ok: boolean;
	message: string;
	state: TodoState;
	error?: string;
}

export interface TodoDetails {
	action: TodoActionName;
	todos: Todo[];
	nextId: number;
	error?: string;
}
