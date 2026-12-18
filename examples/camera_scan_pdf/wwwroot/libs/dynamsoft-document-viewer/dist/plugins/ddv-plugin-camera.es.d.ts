/**
 * @deprecated Camera capture functionality will be removed in a future version.
 */
export declare const CameraPlugin: DDVPlugin;
interface CapabilityRegistry {
	provide<T>(key: string, capability: T): DisposableHandle;
	get<T>(key: string): T | undefined;
	has(key: string): boolean;
}
interface Command {
	readonly id: string;
	execute(): void | Promise<void>;
	undo?(): void | Promise<void>;
}
interface CommandBus {
	execute(command: Command): Promise<void>;
	undo(): Promise<boolean>;
	redo(): Promise<boolean>;
	clear(): void;
}
interface DDVPlugin<Options = unknown> {
	readonly id: string;
	readonly version?: string;
	readonly requires?: readonly string[];
	readonly provides?: readonly string[];
	install(context: PluginContext, options?: Options): DisposableHandle;
}
interface DisposableHandle {
	dispose(): void;
}
interface EventBus {
	on<T>(event: string, handler: (payload: T) => void): DisposableHandle;
	emit<T>(event: string, payload: T): void;
}
interface PluginContext {
	readonly events: EventBus;
	readonly services: ServiceRegistry;
	readonly capabilities: CapabilityRegistry;
	readonly commands: CommandBus;
}
interface ServiceRegistry {
	set<T>(key: string, service: T): DisposableHandle;
	get<T>(key: string): T | undefined;
	has(key: string): boolean;
}

export {};
