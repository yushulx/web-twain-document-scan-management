declare module 'dwt' {
  export interface DwtDevice {
    displayName: string;
    deviceType?: number;
    [key: string]: unknown;
  }

  export interface DwtAcquireOptions {
    IfShowUI?: boolean;
    IfCloseSourceAfterAcquire?: boolean;
    IfFeederEnabled?: boolean;
    IfDuplexEnabled?: boolean;
    Resolution?: number;
    PixelType?: number;
  }

  export interface DwtInstance {
    HowManyImagesInBuffer: number;
    IfShowFileDialog: boolean;
    GetDevicesAsync(deviceType?: number, refresh?: boolean): Promise<DwtDevice[]>;
    SelectDeviceAsync(device: DwtDevice): Promise<boolean>;
    AcquireImageAsync(options?: DwtAcquireOptions): Promise<void>;
    LoadImageEx(
      fileName: string,
      imageType: number,
      onSuccess: () => void,
      onFailure: (errorCode: number, errorString: string) => void
    ): void;
    Addon: {
      PDF: {
        SetReaderOptions(options: {
          convertMode: number;
          renderOptions?: { renderDPI?: number };
        }): void;
      };
    };
  }

  const Dynamsoft: {
    DWT: {
      AutoLoad: boolean;
      ProductKey: string;
      ResourcesPath: string;
      Containers: Array<{ ContainerId: string; Width: string; Height: string }>;
      EnumDWT_PixelType: { TWPT_BW: number; TWPT_GRAY: number; TWPT_RGB: number };
      EnumDWT_ConvertMode: { CM_RENDERALL: number };
      EnumDWT_ImageType: { IT_ALL: number; IT_PDF: number };
      RegisterEvent(name: string, callback: (...args: any[]) => void): void;
      UnregisterEvent(name: string, callback: (...args: any[]) => void): void;
      GetWebTwain(containerId: string): DwtInstance | null;
      Load(): void;
      Unload(): void;
    };
  };

  export default Dynamsoft;
}
