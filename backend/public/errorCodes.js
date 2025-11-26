// Error Code Database from C3000/Logicontrol Host CGI Interface v1.24 and C2 Host TCP/IP Interface
// Comprehensive error code definitions for industrial machine monitoring

const ERROR_CODE_DATABASE = {
    // Global CGI Interface Return Values (Hex Format)
    cgi: {
        '0xFFF8': {
            decimal: 65528,
            description: 'No CGI-interface available',
            detail: 'The CGI interface is not available. This happens when UDP interface is enabled or LogiControl 200 Server is active.',
            severity: 'critical',
            action: 'Check if UDP mode is enabled in menu 1.4.4 (Parameter 400.1). Disable UDP if CGI is required.',
            category: 'Interface Error'
        },
        '0xFFF9': {
            decimal: 65529,
            description: 'Host function of the control is busy',
            detail: 'The machine control system is currently processing another command or is busy.',
            severity: 'warning',
            action: 'Wait for the current operation to complete before sending new commands.',
            category: 'Busy State'
        },
        '0xFFFA': {
            decimal: 65530,
            description: 'Unit is in fire alarm function',
            detail: 'A fire alarm has been triggered in the system. All operations are halted for safety.',
            severity: 'critical',
            action: 'Immediately check fire safety systems. Follow emergency procedures. System will remain locked until alarm is cleared.',
            category: 'Emergency'
        },
        '0xFFFB': {
            decimal: 65531,
            description: 'Unit is not in host menu (HMI)',
            detail: 'The machine is not in the correct operating mode to accept host commands. The HMI must be in automatic/host mode.',
            severity: 'error',
            action: 'Switch the machine to Host/Automatic mode through the HMI interface.',
            category: 'Mode Error'
        },
        '0xFFFC': {
            decimal: 65532,
            description: 'Unknown command',
            detail: 'The command sent to the controller is not recognized or supported.',
            severity: 'error',
            action: 'Verify the command code. Check firmware version compatibility. Refer to CGI interface documentation.',
            category: 'Command Error'
        },
        '0xFFFD': {
            decimal: 65533,
            description: 'Unit is in standby mode',
            detail: 'The machine is currently in standby mode and cannot process commands.',
            severity: 'warning',
            action: 'Exit standby mode through HMI or send wake-up command (if supported).',
            category: 'Standby'
        },
        '0xFFFE': {
            decimal: 65534,
            description: 'Selected function momentarily not possible',
            detail: 'The requested function cannot be executed at this moment due to current machine state or conditions.',
            severity: 'warning',
            action: 'Retry the operation after a short delay. Check machine status and ensure preconditions are met.',
            category: 'Temporary Error'
        },
        '0xFFFF': {
            decimal: 65535,
            description: 'Unit is in SERVICE mode',
            detail: 'The machine is in service/maintenance mode. All host functions are disabled for safety. This also occurs during VPN remote access.',
            severity: 'error',
            action: 'Exit service mode to resume normal operations. If VPN access is active, terminate it to unlock CGI interface.',
            category: 'Service Mode'
        }
    },

    // GetVersion (0x0001) Response Codes
    '0x0001': {
        '0x00010000': {
            decimal: 0,
            description: 'Successful - No error',
            detail: 'Version query executed successfully.',
            severity: 'success',
            action: 'No action required.',
            category: 'Success'
        }
    },

    // GetDoorStatus (0x0002) Response Codes
    '0x0002': {
        '0x00020000': {
            decimal: 0,
            description: 'Successful - No error',
            detail: 'Door status query completed successfully.',
            severity: 'success',
            action: 'No action required.',
            category: 'Success'
        },
        '0x00020001': {
            decimal: 1,
            description: 'HostID (HI) invalid',
            detail: 'The specified Host Identification is not valid or not recognized by the system.',
            severity: 'error',
            action: 'Verify the HostID parameter. Ensure it matches configured access opening number.',
            category: 'Parameter Error'
        },
        '0x00020007': {
            decimal: 7,
            description: 'LevelLower invalid',
            detail: 'The lower level parameter is invalid or out of range.',
            severity: 'error',
            action: 'Check LevelLower value is within valid range for this machine configuration.',
            category: 'Parameter Error'
        },
        '0x00020008': {
            decimal: 8,
            description: 'LevelUpper invalid',
            detail: 'The upper level parameter is invalid or out of range.',
            severity: 'error',
            action: 'Check LevelUpper value is within valid range for this machine configuration.',
            category: 'Parameter Error'
        }
    },

    // DriveTray (0x0003) Response Codes
    '0x0003': {
        '0x00030000': {
            decimal: 0,
            description: 'Successful - No error',
            detail: 'Tray drive command executed successfully.',
            severity: 'success',
            action: 'No action required.',
            category: 'Success'
        },
        '0x00030010': {
            decimal: 16,
            description: 'TrayLower and TrayLift conflict',
            detail: 'TrayLower and TrayLift are both valid and have the same number.',
            severity: 'error',
            action: 'Verify tray numbers. Only one parameter should be set or they must reference different trays.',
            category: 'Parameter Conflict'
        },
        '0x00030011': {
            decimal: 17,
            description: 'TrayUpper and TrayLift conflict',
            detail: 'TrayUpper and TrayLift are both valid and have the same number.',
            severity: 'error',
            action: 'Verify tray numbers. Only one parameter should be set or they must reference different trays.',
            category: 'Parameter Conflict'
        },
        '0x00030012': {
            decimal: 18,
            description: 'TrayLower already requested from another opening',
            detail: 'The tray has been requested from a different access opening.',
            severity: 'warning',
            action: 'Wait for the tray to complete its current operation or cancel the other request.',
            category: 'Busy State'
        },
        '0x00030013': {
            decimal: 19,
            description: 'TrayUpper already requested from another opening',
            detail: 'The tray has been requested from a different access opening.',
            severity: 'warning',
            action: 'Wait for the tray to complete its current operation or cancel the other request.',
            category: 'Busy State'
        },
        '0x0003001A': {
            decimal: 26,
            description: 'Invalid tray number',
            detail: 'Tray number exceeds valid range (> 99999).',
            severity: 'error',
            action: 'Ensure tray number is within valid range (0-99999).',
            category: 'Parameter Error'
        }
    },

    // RestoreTray (0x0004) Response Codes
    '0x0004': {
        '0x00040000': {
            decimal: 0,
            description: 'Successful - No error',
            detail: 'Tray restore command executed successfully.',
            severity: 'success',
            action: 'No action required.',
            category: 'Success'
        },
        '0x00040020': {
            decimal: 32,
            description: 'Tray on level 0 is unknown',
            detail: 'The tray in level 0 is not recognized by the system.',
            severity: 'error',
            action: 'Verify tray registration. May need to perform AddTray command first.',
            category: 'Tray Unknown'
        }
    },

    // AddTray (0x0007) Response Codes
    '0x0007': {
        '0x00070000': {
            decimal: 0,
            description: 'Successful - No error',
            detail: 'Tray added successfully.',
            severity: 'success',
            action: 'No action required.',
            category: 'Success'
        },
        '0x0007000D': {
            decimal: 13,
            description: 'Other tray in opening',
            detail: 'Another tray is currently present in the access opening.',
            severity: 'error',
            action: 'Remove or process the existing tray before adding a new one.',
            category: 'Conflict'
        },
        '0x0007001A': {
            decimal: 26,
            description: 'Invalid tray number',
            detail: 'Tray number exceeds valid range (> 99999).',
            severity: 'error',
            action: 'Ensure tray number is within valid range (0-99999).',
            category: 'Parameter Error'
        }
    },

    // TCP/IP Interface Response Codes
    tcp: {
        'ACK': {
            code: 6,
            description: 'Positive Acknowledgement',
            detail: 'Command received and processed successfully.',
            severity: 'success',
            action: 'No action required. Continue normal operation.',
            category: 'Success'
        },
        'NAK': {
            code: 21,
            description: 'Negative Acknowledgement',
            detail: 'Command failed due to checksum error, parity error, or invalid characters.',
            severity: 'error',
            action: 'Retransmit the command. Check data integrity and valid character set (ASCII 20-7E hex).',
            category: 'Transmission Error'
        },
        'EOT': {
            code: 4,
            description: 'Buffer Full / End of Transmission',
            detail: 'Communication buffer is full and cannot accept more data.',
            severity: 'warning',
            action: 'Wait for buffer to clear or delete processed data lines before sending new commands.',
            category: 'Buffer Full'
        },
        'BEL': {
            code: 7,
            description: 'Carrier Not Available',
            detail: 'The requested carrier/tray is not available in vertical carousel systems.',
            severity: 'error',
            action: 'Verify carrier number and availability. Check if carrier is in use or located elsewhere.',
            category: 'Resource Unavailable'
        },
        'SO': {
            code: 14,
            description: 'Access Conflict',
            detail: 'The process was aborted because E1 or E2 communication buffer access is active.',
            severity: 'warning',
            action: 'Wait for current buffer access to complete before sending new commands.',
            category: 'Busy State'
        },
        'SI': {
            code: 15,
            description: 'No Data Available',
            detail: 'Start process cannot be executed because no data line is available in the E-communication buffer.',
            severity: 'warning',
            action: 'Add data to the appropriate E-buffer before attempting to start.',
            category: 'No Data'
        },
        'ETB': {
            code: 23,
            description: 'No Data Line Available / End of Block',
            detail: 'No processed data lines are available in the recall buffer.',
            severity: 'info',
            action: 'No action if expected. Otherwise, check if operations have been completed.',
            category: 'Info'
        }
    },

    // Custom Application Error Codes
    custom: {
        'CONN': {
            description: 'Connection Error',
            detail: 'Unable to establish communication with the machine. This is a dashboard-level error indicating network connectivity problems, timeout, or the machine is not responding to requests.',
            severity: 'critical',
            action: 'Check: 1) Network cable connections, 2) Machine power status, 3) IP address and port configuration, 4) Firewall settings, 5) Machine is powered on and network interface is active.',
            category: 'Network Error'
        },
        'MACH': {
            description: 'Machine Communication Error',
            detail: 'The machine responded but returned an error or invalid data. This indicates the machine is reachable but experiencing internal problems or protocol issues.',
            severity: 'error',
            action: 'Check: 1) Machine HMI display for error messages, 2) Machine is not in SERVICE mode, 3) Protocol settings match (CGI vs TCP/IP), 4) Machine firmware version compatibility.',
            category: 'Communication Error'
        },
        '0000': {
            description: 'No Error - Normal Operation',
            detail: 'Error code 0000 indicates the machine is operating normally without any error conditions.',
            severity: 'success',
            action: 'No action required. Machine is functioning properly.',
            category: 'Normal'
        },
        '0': {
            description: 'No Error - Normal Operation',
            detail: 'Error code 0 indicates the machine is operating normally without any error conditions.',
            severity: 'success',
            action: 'No action required. Machine is functioning properly.',
            category: 'Normal'
        },
        'TIMEOUT': {
            description: 'Request Timeout',
            detail: 'The machine did not respond within the expected time period. Network latency or machine processing delays may be occurring.',
            severity: 'warning',
            action: 'Check network performance and machine load. Increase timeout value if network is slow. Verify machine is not overloaded with requests.',
            category: 'Timeout'
        },
        '2147485749': {
            decimal: 2147485749,
            rawCode: 2101,
            description: 'Opening Warning - Error 2101',
            detail: 'Non-critical opening-specific warning (OpeningMsg error code 2101). The high bit (0x80000000) indicates an error flag. Machine continues to operate normally despite this warning. This may indicate a minor sensor issue, calibration warning, or maintenance reminder.',
            severity: 'warning',
            action: 'Check the machine HMI display for the specific error message text. Schedule maintenance inspection if error persists. Monitor machine operation - no immediate action required as machine remains operational.',
            category: 'Opening Warning'
        },
        '2101': {
            decimal: 2101,
            description: 'Opening Error 2101',
            detail: 'Opening-specific error code. Typically indicates minor sensor issues, calibration warnings, or maintenance reminders in the 2000-2999 range.',
            severity: 'warning',
            action: 'Check machine HMI display for detailed message. Schedule maintenance if persistent.',
            category: 'Opening Warning'
        },
        'ERR': {
            description: 'Unspecified Error',
            detail: 'The machine has reported an error condition but the specific error code was not transmitted or captured. This is a fallback error status used when the error details are unavailable.',
            severity: 'error',
            action: 'Check: 1) Machine HMI display for specific error message, 2) Backend logs for detailed error information, 3) Network connectivity, 4) Contact service if error persists.',
            category: 'General Error'
        }
    },

    // C2000-Specific Operating Modes (TCP/IP Interface)
    c2000_modes: {
        '0': {
            description: 'Host-Mode Active',
            detail: 'C2000 control is in Host-Mode, ready to receive and execute commands from the host system.',
            severity: 'success',
            action: 'Normal operation mode for automated control.',
            category: 'C2000 Mode'
        },
        '1': {
            description: 'Host-Order Active',
            detail: 'A host command is currently being executed by the C2000 control.',
            severity: 'info',
            action: 'Wait for current operation to complete before sending new commands.',
            category: 'C2000 Mode'
        },
        '2': {
            description: 'Wait for Access',
            detail: 'C2000 is waiting for access to communication buffer or tray position.',
            severity: 'warning',
            action: 'System is in waiting state. Check buffer status and tray availability.',
            category: 'C2000 Mode'
        },
        '3': {
            description: 'Manual-Mode Active',
            detail: 'C2000 control is in Manual-Mode. Host commands are not accepted in this mode.',
            severity: 'error',
            action: 'Switch C2000 to Host-Mode via HMI to enable automated control.',
            category: 'C2000 Mode'
        }
    },

    // C2000-Specific Error/Status Codes
    c2000_status: {
        'E1_BUFFER_ACTIVE': {
            description: 'E1 Communication Buffer Access Active',
            detail: 'The E1 communication buffer is currently being accessed. Commands are queued and processed from this buffer.',
            severity: 'info',
            action: 'Normal operation. Commands in E1 buffer are being processed.',
            category: 'C2000 Buffer'
        },
        'E2_BUFFER_ACTIVE': {
            description: 'E2 Communication Buffer Access Active',
            detail: 'The E2 communication buffer is currently being accessed. This is used for parallel command processing.',
            severity: 'info',
            action: 'Normal operation. Commands in E2 buffer are being processed.',
            category: 'C2000 Buffer'
        },
        'ACCESS_LOCKED': {
            description: 'Access Opening Locked',
            detail: 'The access opening is locked. This occurs when another opening has priority or during maintenance.',
            severity: 'warning',
            action: 'Wait for access to be released or check multi-opening priority settings.',
            category: 'C2000 Access'
        },
        'COMPUTER_CALL': {
            description: 'Computer Call Active',
            detail: 'Operator has initiated a computer call via function keys (F2, F2+F3, F2+F4) on the C2000 HMI.',
            severity: 'info',
            action: 'Respond to operator call. Check display for part number or order details.',
            category: 'C2000 Operator'
        }
    },

    // C2000 Machine Error Codes (from T3 Protocol Status Response)
    // Error codes displayed on machine HMI (E1000+E100+E10+E1 field)
    // Keys use 4-digit format as sent by C2000 machines (0001, 0002, etc.)
    // Reference: C2 Host TCP/IP Interface v1.14 - Status Response Field E1000-E1
    c2000_firmware_errors: {
        '0000': {
            decimal: 0,
            description: 'Successful completion',
            detail: 'Operation completed successfully without errors.',
            severity: 'success',
            action: 'No action required.',
            category: 'C2000 Machine Error'
        },
        '0001': {
            decimal: 1,
            description: 'Access denied',
            detail: 'Access to the requested resource or operation was denied. This typically occurs when the machine is in manual mode or not in host control mode.',
            severity: 'warning',
            action: 'Check machine operating mode. If in manual mode, this is normal operation and not a machine error. Switch to automatic/host mode if remote control is required.',
            category: 'C2000 Firmware'
        },
        '0002': {
            decimal: 2,
            description: 'Invalid access',
            detail: 'The access request is invalid or malformed.',
            severity: 'error',
            action: 'Verify command parameters and access credentials.',
            category: 'C2000 Machine Error'
        },
        '0003': {
            decimal: 3,
            description: 'Too many open files',
            detail: 'The system has exceeded the maximum number of open files.',
            severity: 'error',
            action: 'Close unused files or restart the system.',
            category: 'C2000 Machine Error'
        },
        '0004': {
            decimal: 4,
            description: 'Directory or path not found',
            detail: 'The specified directory or file path does not exist.',
            severity: 'error',
            action: 'Verify the path exists and is correctly specified.',
            category: 'C2000 Machine Error'
        },
        '0005': {
            decimal: 5,
            description: 'Invalid handle',
            detail: 'The file or resource handle is invalid.',
            severity: 'error',
            action: 'Reopen the resource or restart the operation.',
            category: 'C2000 Machine Error'
        },
        '0006': {
            decimal: 6,
            description: 'Invalid name',
            detail: 'The specified name is invalid or contains illegal characters.',
            severity: 'error',
            action: 'Use valid naming conventions without special characters.',
            category: 'C2000 Machine Error'
        },
        '0007': {
            decimal: 7,
            description: 'Invalid slot',
            detail: 'The specified slot number is invalid or out of range.',
            severity: 'error',
            action: 'Verify slot number is within valid range.',
            category: 'C2000 Machine Error'
        },
        '0008': {
            decimal: 8,
            description: 'Medium out of free space',
            detail: 'The storage medium has run out of available space.',
            severity: 'critical',
            action: 'Free up storage space by deleting unnecessary files or backup data.',
            category: 'C2000 Machine Error'
        },
        '0009': {
            decimal: 9,
            description: 'Verifier error during write',
            detail: 'Data verification failed after write operation.',
            severity: 'error',
            action: 'Check storage medium integrity. Retry operation or replace storage.',
            category: 'C2000 Machine Error'
        },
        '0010': {
            decimal: 10,
            description: 'PC-card not formatted?',
            detail: 'The PC card appears to be unformatted or has an unrecognized format.',
            severity: 'error',
            action: 'Format the PC card or use a properly formatted card.',
            category: 'C2000 Machine Error'
        },
        '0020': {
            decimal: 20,
            description: 'Unspecified error',
            detail: 'An unspecified error has occurred in the system.',
            severity: 'error',
            action: 'Check system logs for details. Contact service if error persists.',
            category: 'C2000 Machine Error'
        },
        '0021': {
            decimal: 21,
            description: 'Hardware error',
            detail: 'A hardware component has malfunctioned or failed.',
            severity: 'critical',
            action: 'Contact service technician for hardware diagnostics and repair.',
            category: 'C2000 Machine Error'
        },
        '0022': {
            decimal: 22,
            description: 'Slot does not exist',
            detail: 'The specified slot number does not exist in the system.',
            severity: 'error',
            action: 'Verify slot configuration and use valid slot numbers.',
            category: 'C2000 Machine Error'
        },
        '0023': {
            decimal: 23,
            description: 'No card',
            detail: 'No card is present in the specified slot.',
            severity: 'warning',
            action: 'Insert a valid card into the slot.',
            category: 'C2000 Machine Error'
        },
        '0024': {
            decimal: 24,
            description: 'Header failure',
            detail: 'The data header is corrupted or invalid.',
            severity: 'error',
            action: 'Check data integrity. May need to reinitialize or reformat.',
            category: 'C2000 Machine Error'
        },
        '0025': {
            decimal: 25,
            description: 'Sector failure',
            detail: 'A sector on the storage medium has failed.',
            severity: 'critical',
            action: 'Storage medium may be failing. Backup data and replace medium.',
            category: 'C2000 Machine Error'
        },
        '0026': {
            decimal: 26,
            description: 'PC-card memory type unknown',
            detail: 'The PC card memory type is not recognized by the system.',
            severity: 'error',
            action: 'Use a compatible PC card type. Check card specifications.',
            category: 'C2000 Machine Error'
        },
        '0027': {
            decimal: 27,
            description: 'Deletion error',
            detail: 'Failed to delete the specified file or data.',
            severity: 'error',
            action: 'Check if file is in use or protected. Verify permissions.',
            category: 'C2000 Machine Error'
        },
        '0028': {
            decimal: 28,
            description: 'Insufficient memory',
            detail: 'Not enough memory available to complete the operation.',
            severity: 'error',
            action: 'Free up memory by closing applications or clearing cache.',
            category: 'C2000 Machine Error'
        },
        '0029': {
            decimal: 29,
            description: 'Error during write',
            detail: 'An error occurred while writing data to storage.',
            severity: 'error',
            action: 'Check storage medium. Retry operation or replace storage.',
            category: 'C2000 Machine Error'
        },
        '0030': {
            decimal: 30,
            description: 'Write protection',
            detail: 'The storage medium is write-protected.',
            severity: 'warning',
            action: 'Remove write protection from the storage medium.',
            category: 'C2000 Machine Error'
        },
        '0031': {
            decimal: 31,
            description: 'Error during read',
            detail: 'An error occurred while reading data from storage.',
            severity: 'error',
            action: 'Check storage medium integrity. Clean contacts or replace storage.',
            category: 'C2000 Machine Error'
        },
        '0040': {
            decimal: 40,
            description: 'Protocol time out',
            detail: 'Communication protocol timeout - no response within expected time.',
            severity: 'warning',
            action: 'Check network connection. Retry operation.',
            category: 'C2000 Machine Error'
        },
        '0041': {
            decimal: 41,
            description: 'Reception problems',
            detail: 'Problems receiving data over the communication interface.',
            severity: 'error',
            action: 'Check cable connections and communication settings.',
            category: 'C2000 Machine Error'
        },
        '0042': {
            decimal: 42,
            description: 'Invalid telegram size',
            detail: 'The received telegram size is invalid or out of range.',
            severity: 'error',
            action: 'Check communication protocol settings and data format.',
            category: 'C2000 Machine Error'
        },
        '0043': {
            decimal: 43,
            description: 'Incorrect checksum',
            detail: 'Data checksum verification failed - data may be corrupted.',
            severity: 'error',
            action: 'Retry transmission. Check for communication interference.',
            category: 'C2000 Machine Error'
        },
        '0044': {
            decimal: 44,
            description: 'Unknown command',
            detail: 'The received command is not recognized by the system.',
            severity: 'error',
            action: 'Verify command syntax and firmware compatibility.',
            category: 'C2000 Machine Error'
        },
        '0045': {
            decimal: 45,
            description: 'Wrong parameter for command',
            detail: 'The command parameters are incorrect or out of range.',
            severity: 'error',
            action: 'Check command documentation and correct parameters.',
            category: 'C2000 Machine Error'
        },
        '0046': {
            decimal: 46,
            description: 'Problems during firmware update',
            detail: 'An error occurred during firmware update process.',
            severity: 'critical',
            action: 'Do not power off. Contact service technician immediately.',
            category: 'C2000 Machine Error'
        },
        '100': {
            decimal: 100,
            description: 'File name has no correct extension',
            detail: 'The file name does not have the correct file extension.',
            severity: 'error',
            action: 'Ensure file has proper extension (e.g., .dat, .cfg).',
            category: 'C2000 PC-Flash-Card'
        },
        '101': {
            decimal: 101,
            description: 'File name is illegal',
            detail: 'The file name contains illegal characters or format.',
            severity: 'error',
            action: 'Use valid file naming conventions.',
            category: 'C2000 PC-Flash-Card'
        },
        '102': {
            decimal: 102,
            description: 'File name contains illegal characters',
            detail: 'The file name contains characters that are not allowed.',
            severity: 'error',
            action: 'Remove special characters from file name.',
            category: 'C2000 PC-Flash-Card'
        },
        '103': {
            decimal: 103,
            description: 'File name contains more than 8 characters',
            detail: 'The file name exceeds the 8-character limit (DOS 8.3 format).',
            severity: 'error',
            action: 'Shorten file name to 8 characters or less.',
            category: 'C2000 PC-Flash-Card'
        },
        '104': {
            decimal: 104,
            description: 'Path contains illegal characters',
            detail: 'The file path contains characters that are not allowed.',
            severity: 'error',
            action: 'Use valid path format without special characters.',
            category: 'C2000 PC-Flash-Card'
        },
        '105': {
            decimal: 105,
            description: 'Drive name contains illegal characters',
            detail: 'The drive name contains invalid characters.',
            severity: 'error',
            action: 'Use valid drive letter (A-Z).',
            category: 'C2000 PC-Flash-Card'
        },
        '106': {
            decimal: 106,
            description: 'Drive name contains no back-slash \\',
            detail: 'The drive name is missing the required backslash separator.',
            severity: 'error',
            action: 'Add backslash after drive letter (e.g., C:\\).',
            category: 'C2000 PC-Flash-Card'
        },
        '107': {
            decimal: 107,
            description: 'When testing the extension, an illegal character was found',
            detail: 'The file extension contains invalid characters.',
            severity: 'error',
            action: 'Use only alphanumeric characters in extension.',
            category: 'C2000 PC-Flash-Card'
        },
        '108': {
            decimal: 108,
            description: 'When testing the extension, more than 3 characters were found',
            detail: 'The file extension exceeds 3 characters (DOS 8.3 format).',
            severity: 'error',
            action: 'Use extension with 3 characters or less.',
            category: 'C2000 PC-Flash-Card'
        },
        '109': {
            decimal: 109,
            description: 'When extracting the path, no extension and no file name were found',
            detail: 'The path is incomplete - missing both file name and extension.',
            severity: 'error',
            action: 'Provide complete file path with name and extension.',
            category: 'C2000 PC-Flash-Card'
        },
        '110': {
            decimal: 110,
            description: 'File name has no correct extension',
            detail: 'The file extension is not recognized or supported.',
            severity: 'error',
            action: 'Use supported file extension.',
            category: 'C2000 PC-Flash-Card'
        },
        '111': {
            decimal: 111,
            description: 'Logical path is incorrect',
            detail: 'The logical path structure is invalid.',
            severity: 'error',
            action: 'Verify path structure and syntax.',
            category: 'C2000 PC-Flash-Card'
        },
        '112': {
            decimal: 112,
            description: 'Maximum Backup files (9999999) reached; REMEDY: 9999999 re-name to 1, 9999998 re-name to 2, etc',
            detail: 'The backup file counter has reached its maximum value.',
            severity: 'warning',
            action: 'Rename backup files: 9999999→1, 9999998→2, etc.',
            category: 'C2000 PC-Flash-Card'
        },
        '113': {
            decimal: 113,
            description: 'Target could not be opened on RAM-disc (C2000)',
            detail: 'Failed to open target file on RAM disk.',
            severity: 'error',
            action: 'Check RAM disk availability and permissions.',
            category: 'C2000 PC-Flash-Card'
        },
        '114': {
            decimal: 114,
            description: 'Target could not be closed on RAM-disc (C2000)',
            detail: 'Failed to close target file on RAM disk.',
            severity: 'error',
            action: 'Check for file locks or disk errors.',
            category: 'C2000 PC-Flash-Card'
        },
        '115': {
            decimal: 115,
            description: 'Old data base backup could not be deleted',
            detail: 'Failed to delete old backup file.',
            severity: 'warning',
            action: 'Manually delete old backup or check file permissions.',
            category: 'C2000 PC-Flash-Card'
        },
        '116': {
            decimal: 116,
            description: 'Old C2000-Backup could not be deleted',
            detail: 'Failed to delete old C2000 backup file.',
            severity: 'warning',
            action: 'Manually delete old backup or check file permissions.',
            category: 'C2000 PC-Flash-Card'
        },
        '117': {
            decimal: 117,
            description: 'Maximum number of backup files or paths was reached',
            detail: 'The system has reached the maximum number of backup files.',
            severity: 'warning',
            action: 'Delete old backups to free up space.',
            category: 'C2000 PC-Flash-Card'
        },
        '118': {
            decimal: 118,
            description: 'An unauthorised attempt was made to re-store a file (either extension (*.dat) not available or incorrect CPU-number)',
            detail: 'Restore attempt failed due to wrong extension or CPU number mismatch.',
            severity: 'error',
            action: 'Verify file has .dat extension and matches CPU number.',
            category: 'C2000 PC-Flash-Card'
        },
        '119': {
            decimal: 119,
            description: 'CPU-Number not compatible with unit',
            detail: 'The CPU number in the file does not match this unit.',
            severity: 'error',
            action: 'Use backup file from correct CPU/unit.',
            category: 'C2000 PC-Flash-Card'
        },
        '120': {
            decimal: 120,
            description: 'Card contains too many files',
            detail: 'The PC card has exceeded the maximum number of files. Possible causes: 1) more than 20 units (CPU directories) exist, 2) more than 3 databases exist, 3) more than 3 backups of the same format.',
            severity: 'error',
            action: 'Delete unnecessary files or directories from card.',
            category: 'C2000 PC-Flash-Card'
        },
        '121': {
            decimal: 121,
            description: 'File attributes invalid',
            detail: 'The file attributes are corrupted or invalid.',
            severity: 'error',
            action: 'Check file integrity or recreate file.',
            category: 'C2000 PC-Flash-Card'
        },
        '122': {
            decimal: 122,
            description: 'Impossible to set write protected',
            detail: 'Cannot enable write protection. Possible causes: Write protection was activated in "Properties" during backup; a new file is generated. The old file cannot be deleted.',
            severity: 'error',
            action: 'Disable write protection in file properties before backup.',
            category: 'C2000 PC-Flash-Card'
        },
        '123': {
            decimal: 123,
            description: 'File valid, but write protected (see 122)',
            detail: 'File is valid but write-protected.',
            severity: 'warning',
            action: 'Remove write protection if modification needed.',
            category: 'C2000 PC-Flash-Card'
        },
        '124': {
            decimal: 124,
            description: 'Directory with correct extension (.DB), but letter included in backup number',
            detail: 'Backup directory name contains letters in the number field.',
            severity: 'error',
            action: 'Use only numeric characters in backup number.',
            category: 'C2000 PC-Flash-Card'
        },
        '125': {
            decimal: 125,
            description: 'Directory with correct extension (.CPU), but letter included in backup number',
            detail: 'CPU directory name contains letters in the number field.',
            severity: 'error',
            action: 'Use only numeric characters in CPU number.',
            category: 'C2000 PC-Flash-Card'
        },
        '126': {
            decimal: 126,
            description: 'File cannot open',
            detail: 'Unable to open the specified file.',
            severity: 'error',
            action: 'Check file exists and is not locked by another process.',
            category: 'C2000 PC-Flash-Card'
        },
        '127': {
            decimal: 127,
            description: 'Directory unknown',
            detail: 'The specified directory does not exist.',
            severity: 'error',
            action: 'Verify directory path is correct.',
            category: 'C2000 PC-Flash-Card'
        },
        '128': {
            decimal: 128,
            description: 'During "Re-store" PC flashcard cannot be read',
            detail: 'Cannot read from PC flash card during restore operation.',
            severity: 'critical',
            action: 'Check card is properly inserted. Clean contacts. Try different card.',
            category: 'C2000 PC-Flash-Card'
        }
    },

    // Kardex Machine Status Messages (from Operating Manual)
    // Message codes displayed on machine HMI during operation
    machine_messages: {
        '2001': {
            decimal: 2001,
            description: 'Message text 100: CAN-error',
            detail: 'The connected frequency inverter has switched off. Disconnect the unit from mains power and wait 3 minutes until the voltage in the inverter has disappeared. Switch the unit back on again. If the fault reappears contact a service technician!',
            severity: 'critical',
            action: 'Power cycle the unit (disconnect, wait 3 minutes, reconnect). If error persists, contact service technician.',
            category: 'Inverter Error'
        },
        '2002': {
            decimal: 2002,
            description: 'Inverter 100 not found',
            detail: 'This message may be displayed during the unit initialization phase. Press the Enter key to confirm the message. If the message does not disappear contact a service technician!',
            severity: 'warning',
            action: 'Press Enter to confirm. If message persists after initialization, contact service technician.',
            category: 'Inverter Error'
        },
        '2101': {
            decimal: 2101,
            description: 'Safety circuit',
            detail: 'The safety circuit was interrupted. Resume readiness for operation!',
            severity: 'error',
            action: 'Check safety circuit. Resume readiness for operation through HMI.',
            category: 'Safety System'
        },
        '2102': {
            decimal: 2102,
            description: 'Emergency stop',
            detail: 'The EMERGENCY SWITCH button was pressed. Check the safety area. Release the EMERGENCY SWITCH of the respective access opening by turning it switch clock-wise. To resume readiness for operation, press the green Ready key on the OPD.',
            severity: 'critical',
            action: 'Check safety area. Release EMERGENCY SWITCH by turning clockwise. Press green Ready key on OPD.',
            category: 'Emergency'
        },
        '2103': {
            decimal: 2103,
            description: 'Light barrier',
            detail: 'The personal protection light curtain was interrupted. Check the safety area. To resume readiness for operation, press the green Ready key on the OPD.',
            severity: 'error',
            action: 'Check safety area for obstructions. Clear light barrier path. Press green Ready key on OPD.',
            category: 'Safety System'
        },
        '2104': {
            decimal: 2104,
            description: 'Safety relay',
            detail: 'Fault inside the safety switching. Contact a service technician!',
            severity: 'critical',
            action: 'Internal safety relay fault. Contact service technician immediately.',
            category: 'Safety System'
        },
        '2105': {
            decimal: 2105,
            description: 'Program error',
            detail: 'Firmware error. Contact a service technician!',
            severity: 'critical',
            action: 'Firmware/software error detected. Contact service technician for diagnostics and repair.',
            category: 'System Error'
        },
        '2108': {
            decimal: 2108,
            description: '24V output driver',
            detail: 'Failure of one of the control outputs. Contact a service technician!',
            severity: 'critical',
            action: 'Control output failure detected. Contact service technician for hardware repair.',
            category: 'Hardware Error'
        },
        '2114': {
            decimal: 2114,
            description: 'Option not released',
            detail: 'The selected function is not licensed.',
            severity: 'warning',
            action: 'Feature not licensed. Contact Kardex to purchase license for this function.',
            category: 'License Error'
        },
        '2124': {
            decimal: 2124,
            description: 'CAN-bus status: PASSIVE',
            detail: 'Internal hardware error. Contact a service technician!',
            severity: 'critical',
            action: 'CAN bus communication error. Contact service technician for diagnostics.',
            category: 'Communication Error'
        },
        '2125': {
            decimal: 2125,
            description: 'CAN-bus status: ACTIVE',
            detail: 'Internal hardware error. Contact a service technician!',
            severity: 'critical',
            action: 'CAN bus communication error. Contact service technician for diagnostics.',
            category: 'Communication Error'
        },
        '2126': {
            decimal: 2126,
            description: 'CAN-bus status: BUS OFF',
            detail: 'Internal hardware error. Contact a service technician!',
            severity: 'critical',
            action: 'CAN bus offline. Contact service technician for diagnostics and repair.',
            category: 'Communication Error'
        },
        '2127': {
            decimal: 2127,
            description: 'Machine is locked',
            detail: 'This message may be displayed during a short-time power failure. Check the voltage supply of the unit.',
            severity: 'warning',
            action: 'Check power supply and voltage stability. Message should clear after power is restored.',
            category: 'Power Error'
        },
        '2129': {
            decimal: 2129,
            description: 'Ready for operation',
            detail: 'The unit is ready for operation and can be used now.',
            severity: 'success',
            action: 'No action required. Machine is operational.',
            category: 'Status'
        },
        '2131': {
            decimal: 2131,
            description: 'Try again?',
            detail: 'Do you intend to repeat the operation?',
            severity: 'info',
            action: 'Operator prompt. Confirm if operation should be repeated.',
            category: 'Operator Prompt'
        },
        '2132': {
            decimal: 2132,
            description: 'No encoder value',
            detail: 'Internal hardware error. Contact a service technician!',
            severity: 'critical',
            action: 'Encoder hardware failure. Contact service technician for diagnostics and repair.',
            category: 'Hardware Error'
        },
        '2135': {
            decimal: 2135,
            description: 'Continue this process? EN-TER-yes, ESC-no',
            detail: 'Interruption, do you want to continue the operation?',
            severity: 'info',
            action: 'Operator prompt. Press ENTER to continue or ESC to cancel the operation.',
            category: 'Operator Prompt'
        },
        '4611': {
            decimal: 4611,
            description: 'Drive release missing',
            detail: 'Contact a service technician!',
            severity: 'critical',
            action: 'Drive system release signal missing. Contact service technician for diagnostics.',
            category: 'Drive Error'
        },
        '4612': {
            decimal: 4612,
            description: 'Encoder signal monitoring, drive ON',
            detail: 'Contact a service technician!',
            severity: 'critical',
            action: 'Encoder signal monitoring fault while drive is ON. Contact service technician.',
            category: 'Drive Error'
        },
        '4613': {
            decimal: 4613,
            description: 'Encoder signal monitoring, drive OFF',
            detail: 'Contact a service technician!',
            severity: 'critical',
            action: 'Encoder signal monitoring fault while drive is OFF. Contact service technician.',
            category: 'Drive Error'
        },
        '4614': {
            decimal: 4614,
            description: 'Drive contactor monitoring, Drive ON',
            detail: 'Contact a service technician!',
            severity: 'critical',
            action: 'Drive contactor monitoring fault while drive is ON. Contact service technician.',
            category: 'Drive Error'
        },
        '4615': {
            decimal: 4615,
            description: 'Drive contactor monitoring, drive OFF',
            detail: 'Contact a service technician!',
            severity: 'critical',
            action: 'Drive contactor monitoring fault while drive is OFF. Contact service technician.',
            category: 'Drive Error'
        },
        '4616': {
            decimal: 4616,
            description: 'Encoder signal counts in wrong direction(+)',
            detail: 'Contact a service technician!',
            severity: 'critical',
            action: 'Encoder counting in wrong direction (positive). Contact service technician for calibration.',
            category: 'Drive Error'
        },
        '4617': {
            decimal: 4617,
            description: 'Encoder signal counts in wrong direction(-)',
            detail: 'Contact a service technician!',
            severity: 'critical',
            action: 'Encoder counting in wrong direction (negative). Contact service technician for calibration.',
            category: 'Drive Error'
        },
        '5000': {
            decimal: 5000,
            description: 'Wrong user name',
            detail: 'User name does not exist; please check your entry again.',
            severity: 'warning',
            action: 'Verify username spelling and try again. Contact administrator if username should exist.',
            category: 'Authentication Error'
        },
        '5001': {
            decimal: 5001,
            description: 'Wrong password',
            detail: 'Password is not correct; please check your password again.',
            severity: 'warning',
            action: 'Verify password and try again. Use password reset if forgotten.',
            category: 'Authentication Error'
        },
        '5002': {
            decimal: 5002,
            description: 'Access to opening denied',
            detail: 'You are not authorised to work from this access opening.',
            severity: 'error',
            action: 'User does not have permission for this access opening. Contact administrator for access rights.',
            category: 'Authorization Error'
        },
        '5003': {
            decimal: 5003,
            description: 'Temporary password invalid in 30 minutes',
            detail: 'Important information, after 30 minutes this time-limited password will become invalid.',
            severity: 'warning',
            action: 'Temporary password will expire in 30 minutes. Change to permanent password if needed.',
            category: 'Authentication Warning'
        },
        '5004': {
            decimal: 5004,
            description: 'Temporary password not longer valid',
            detail: 'The time for the password entry has expired. Please apply for a new password.',
            severity: 'error',
            action: 'Temporary password has expired. Request a new password from administrator.',
            category: 'Authentication Error'
        },
        '5005': {
            decimal: 5005,
            description: 'Wrong password or wrong confirmation of new password',
            detail: 'Your password is not valid, please check again.',
            severity: 'warning',
            action: 'Password or confirmation does not match. Re-enter password carefully.',
            category: 'Authentication Error'
        },
        '5006': {
            decimal: 5006,
            description: 'User name already exists',
            detail: 'This user name is already being used.',
            severity: 'warning',
            action: 'Choose a different username. This username is already registered.',
            category: 'User Management'
        },
        '5007': {
            decimal: 5007,
            description: 'Group name already exists',
            detail: 'The name of this user group is already being used.',
            severity: 'warning',
            action: 'Choose a different group name. This group name is already registered.',
            category: 'User Management'
        },
        '1001': { decimal: 1001, description: 'Machine is active', detail: 'The unit drive system is active, a positioning process is still continuing.', severity: 'info', action: 'Wait for positioning process to complete.', category: 'Status' },
        '1002': { decimal: 1002, description: 'Done', detail: 'This function was successfully completed.', severity: 'success', action: 'No action required.', category: 'Status' },
        '1003': { decimal: 1003, description: 'Declined', detail: 'The function was not executed.', severity: 'warning', action: 'Review operation and retry if needed.', category: 'Status' },
        '1005': { decimal: 1005, description: 'Searching reference', detail: 'The system is being referenced, i.e. extractor travels to reference position.', severity: 'info', action: 'Wait for reference search to complete.', category: 'Status' },
        '1008': { decimal: 1008, description: 'Fetch tray', detail: 'Process "Retrieve tray from storage location" is active.', severity: 'info', action: 'Tray retrieval in progress.', category: 'Status' },
        '1009': { decimal: 1009, description: 'Restore tray', detail: 'Process "Transport tray to storage location" is active.', severity: 'info', action: 'Tray storage in progress.', category: 'Status' },
        '1010': { decimal: 1010, description: 'Enter number', detail: 'An entry is required.', severity: 'info', action: 'Enter required number/value.', category: 'Status' },
        '1015': { decimal: 1015, description: 'Tray out of position', detail: 'The tray is not correctly positioned in the access opening. Shift the tray until the message disappears.', severity: 'warning', action: 'Adjust tray position in access opening.', category: 'Tray Position' },
        '1401': { decimal: 1401, description: 'Continue the process?', detail: 'Press confirmation button or abort.', severity: 'info', action: 'Confirm to continue or abort operation.', category: 'Operator Prompt' },
        '1500': { decimal: 1500, description: 'Service requested!', detail: 'The system announced that the regular maintenance interval is exceeded. Contact the responsible service technician.', severity: 'warning', action: 'Schedule maintenance service.', category: 'Maintenance' },
        '1702': { decimal: 1702, description: 'Tray table is incorrect', detail: 'The tray information is not up to date. The machine is no longer operable! Contact a service technician!', severity: 'critical', action: 'Tray table data corrupted. Contact service technician immediately.', category: 'System Error' },
        '1703': { decimal: 1703, description: 'Shelf table is incorrect', detail: 'The shelf information is not up to date. The machine is no longer operable! Contact a service technician!', severity: 'critical', action: 'Shelf table data corrupted. Contact service technician immediately.', category: 'System Error' },
        '1704': { decimal: 1704, description: 'Tray table full, no vacancy', detail: 'The machine is fully occupied. Storage is no longer possible.', severity: 'error', action: 'Remove trays to free up storage space.', category: 'Storage Full' },
        '1705': { decimal: 1705, description: 'Extractor table is incorrect', detail: 'The system data which are required for extractor positioning are not up to date. The machine is no longer operable! Contact a service technician!', severity: 'critical', action: 'Extractor table data corrupted. Contact service technician immediately.', category: 'System Error' },
        '1801': { decimal: 1801, description: 'Tray/number not available', detail: 'A tray with this number cannot be located inside the unit.', severity: 'error', action: 'Verify tray number. Tray may not be in system.', category: 'Tray Error' },
        '1802': { decimal: 1802, description: 'Tray number already exists', detail: 'A new tray with this number already exists inside the unit.', severity: 'error', action: 'Use a different tray number.', category: 'Tray Error' },
        '1803': { decimal: 1803, description: 'Tray blocked for this user', detail: 'OPTION User Administration. The logged on user is denied access to this tray.', severity: 'error', action: 'User does not have permission for this tray.', category: 'Authorization Error' },
        '1804': { decimal: 1804, description: 'Push tray into access opening', detail: 'OPTION Manual tray extraction. Pull the tray from the extraction device and push it into the access opening.', severity: 'info', action: 'Manually push tray into access opening.', category: 'Operator Action' },
        '1805': { decimal: 1805, description: 'Opening unknown', detail: 'The shelf information is not up to date. The machine is no longer operable! Contact a service technician!', severity: 'critical', action: 'Opening data error. Contact service technician.', category: 'System Error' },
        '1807': { decimal: 1807, description: 'Maximum height exceeded', detail: 'The maximum admissible height of the stored goods was exceeded during tray storage. It is also possible that the maximum height is wrongly defined.', severity: 'error', action: 'Reduce tray height or verify maximum height setting.', category: 'Height Error' },
        '1808': { decimal: 1808, description: 'No suitable location found', detail: 'There is no suitable storage location for this tray inside the machine. Activate function Storage compression to create new storage locations.', severity: 'warning', action: 'Run storage compression or remove trays.', category: 'Storage Full' },
        '1810': { decimal: 1810, description: 'Shelf - wrong entry in table', detail: 'The displayed shelf number is not correct. Check the shelf chart.', severity: 'error', action: 'Verify shelf chart data.', category: 'Configuration Error' },
        '1811': { decimal: 1811, description: 'Incorrect shelf number', detail: 'The shelf to which the extractor is to be positioned in either upward or downward movement does not exist in the shelf chart. Check the shelf chart!', severity: 'error', action: 'Verify shelf number in shelf chart.', category: 'Configuration Error' },
        '1812': { decimal: 1812, description: 'Shelf is not vacant', detail: 'The shelf on to which a tray is to be pushed is not vacant. Check the shelf chart!', severity: 'error', action: 'Clear shelf before storing tray.', category: 'Shelf Occupied' },
        '1813': { decimal: 1813, description: 'Reserved height exceeded', detail: 'Message during fixed place storage. The height of the fixed place storage exceeds the height defined in the tray chart! Reduce the height of the article positioned on the tray!', severity: 'error', action: 'Reduce stored goods height.', category: 'Height Error' },
        '1814': { decimal: 1814, description: 'Tray blocked for opening!', detail: 'OPTION User administration. This tray cannot be requested into this access opening.', severity: 'error', action: 'Tray not authorized for this opening.', category: 'Authorization Error' },
        '1816': { decimal: 1816, description: 'Load per tray exceeded', detail: 'OPTION Weight management. The load on the current tray exceeds the maximum admissible load specified on the type identification.', severity: 'error', action: 'Reduce the weight on the tray!', category: 'Weight Error' },
        '1817': { decimal: 1817, description: 'Minimum height not reached', detail: 'A height measured during tray storage is lower than 25mm. Contact a service technician!', severity: 'error', action: 'Check tray contents or contact service.', category: 'Height Error' },
        '1818': { decimal: 1818, description: 'XX-opening occupied by tray', detail: 'OPTION Unit with multiple access openings. The requested tray is positioned in a different access opening. Either re-store the tray or request it into the required opening via the other opening.', severity: 'warning', action: 'Retrieve tray from other opening first.', category: 'Multi-Opening' },
        '1820': { decimal: 1820, description: 'Tray extractor is occupied', detail: 'OPTION Automatic full tray extraction. This tray cannot be transported into the access opening. Another tray is positioned on the full tray extraction device.', severity: 'warning', action: 'Clear tray from extraction device.', category: 'Extractor Occupied' },
        '1821': { decimal: 1821, description: 'Wrong position tray extractor', detail: 'OPTION Automatic full tray extraction. The gripping mechanism of the full tray extraction device is mechanically misaligned. Contact a service technician!', severity: 'critical', action: 'Extractor mechanism misaligned. Contact service.', category: 'Extractor Error' },
        '1822': { decimal: 1822, description: 'Article too high for work level', detail: 'OPTION Unit with multiple access openings OR OPTION Double-access opening. Either the unit has different access opening heights, or this level of the double access opening is too small for the storage goods.', severity: 'error', action: 'Reduce the height of the storage goods!', category: 'Height Error' },
        '1826': { decimal: 1826, description: 'Total load exceeded', detail: 'OPTION Weight management. Safety warning: The maximum admissible total unit load was exceeded during tray storage. Any additional loading is not possible!', severity: 'critical', action: 'Remove trays to reduce total weight.', category: 'Weight Error' },
        '1828': { decimal: 1828, description: 'Stand-by mode', detail: 'All electricity-consuming devices are in a low-consumption status. To reset the unit to full power status, press the stand-by button on the OPD.', severity: 'info', action: 'Press stand-by button to resume.', category: 'Power Mode' },
        '1829': { decimal: 1829, description: 'No vacant area found!', detail: 'There is no vacant storage location for a tray with this height. Possible remedy: storage compression.', severity: 'warning', action: 'Run storage compression.', category: 'Storage Full' },
        '1831': { decimal: 1831, description: 'Invalid lift target position', detail: 'The defined lift target position could lead to a collision e.g. with a shutter door located at the defined position.', severity: 'error', action: 'Adjust lift target position.', category: 'Configuration Error' },
        '1901': { decimal: 1901, description: 'Invalid extractor finger position', detail: 'The extractor fingers are not positioned correctly and positions upper stop or lower stop. Contact a service technician!', severity: 'critical', action: 'Extractor finger positioning error. Contact service.', category: 'Extractor Error' },
        '1902': { decimal: 1902, description: 'Extractor movement took too long', detail: 'A problem has arisen with the extractor drive system. Contact a service technician!', severity: 'critical', action: 'Extractor drive fault. Contact service.', category: 'Extractor Error' },
        '1903': { decimal: 1903, description: 'Extractor motor is overheated', detail: 'The extractor drive is overheated. Disconnect the unit from the mains power. Contact a service technician!', severity: 'critical', action: 'Power off unit. Contact service immediately.', category: 'Extractor Error' },
        '1904': { decimal: 1904, description: 'Incorrect lift position', detail: 'A problem has arisen with the lift positioning. Contact a service technician!', severity: 'critical', action: 'Lift positioning error. Contact service.', category: 'Lift Error' },
        '1905': { decimal: 1905, description: 'Lift positioned at the top', detail: 'The lift is positioned at the upper end stop. Contact a service technician!', severity: 'error', action: 'Lift at top limit. Contact service.', category: 'Lift Error' },
        '1906': { decimal: 1906, description: 'Lift positioned at the bottom', detail: 'The lift is positioned at the lower end stop. Contact a service technician!', severity: 'error', action: 'Lift at bottom limit. Contact service.', category: 'Lift Error' },
        '1907': { decimal: 1907, description: 'Lift control detects overspeed', detail: 'The rotational speed of the Y-axis is too high. Contact a service technician!', severity: 'critical', action: 'Lift overspeed detected. Contact service.', category: 'Lift Error' },
        '1908': { decimal: 1908, description: 'Lift did not reach target speed', detail: 'The rotational speed of the lift is too low. Contact a service technician!', severity: 'critical', action: 'Lift underspeed. Contact service.', category: 'Lift Error' },
        '1909': { decimal: 1909, description: 'Lift dropped on upwards move', detail: 'A problem has arisen with the lift drive. Contact a service technician!', severity: 'critical', action: 'Lift drive failure. Contact service.', category: 'Lift Error' },
        '1910': { decimal: 1910, description: 'Lift has no reference', detail: 'The lift has lost the reference point. Contact a service technician!', severity: 'critical', action: 'Lift reference lost. Contact service.', category: 'Lift Error' },
        '1911': { decimal: 1911, description: 'Lift timeout', detail: 'The lift does not start. Contact a service technician!', severity: 'critical', action: 'Lift startup failure. Contact service.', category: 'Lift Error' },
        '1912': { decimal: 1912, description: 'Lift motor is overheated', detail: 'The lift drive is overheated. Disconnect the unit from mains power. Contact a service technician!', severity: 'critical', action: 'Power off unit. Contact service immediately.', category: 'Lift Error' },
        '1913': { decimal: 1913, description: 'Tray already positioned in opening', detail: 'A tray is positioned in the access opening. Remove the tray and check the tray recognition sensor on the left side of the opening. OPTION Manual tray extraction. A tray is positioned on the manual hinged tray extraction device and a different tray is being requested. Message \"Unexpected tray in access opening\" is displayed. Press function key F1 to acknowledge this error message. Push the tray from the extraction device into the access opening. Request the desired tray again. The red tray is then transported into the access opening.', severity: 'warning', action: 'Remove tray from opening or follow manual extraction procedure.', category: 'Tray Position' },
        '1914': { decimal: 1914, description: 'Target opening occupied by tray', detail: 'A tray is positioned in the target access opening. Remove the tray and check the tray recognition sensor on the left side of the opening.', severity: 'warning', action: 'Remove tray from target opening.', category: 'Tray Position' },
        '1915': { decimal: 1915, description: 'Tray in opening out of position', detail: 'The position of the tray in the access opening is not correct. Place the tray in such a way that the front edges of the tray sliding shoes are in line with the tray supports. OPTION Manual tray extraction. If folded up, the tray can be pulled onto the extraction device. While the tray is being pulled and the opening sensor is active, the following message is displayed: \"Tray in workstation out of position\".', severity: 'warning', action: 'Adjust tray position to align with supports.', category: 'Tray Position' },
        '1916': { decimal: 1916, description: 'Unexpected tray on extractor', detail: 'A tray is positioned on the extractor although the extractor should be vacant. Contact a service technician!', severity: 'error', action: 'Unexpected tray on extractor. Contact service.', category: 'Extractor Error' },
        '1917': { decimal: 1917, description: 'Tray on extractor out of position', detail: 'The tray positioned on the extractor is not correctly positioned. Contact a service technician!', severity: 'error', action: 'Tray misaligned on extractor. Contact service.', category: 'Extractor Error' },
        '1918': { decimal: 1918, description: 'No tray on this shelf', detail: 'A requested tray is not positioned on the storage shelf. Open the tray chart and check \"current shelf\" to verify if the tray is registered. If the current shelf = 0, it is possible to re-register the tray from the unit earlier on.', severity: 'error', action: 'Verify tray location in tray chart.', category: 'Tray Error' },
        '1919': { decimal: 1919, description: 'Table not fully locked', detail: 'OPTION Manual tray extraction. The tray extraction device is in an intermediate position. Check the full tray extraction device.', severity: 'warning', action: 'Check tray extraction device position.', category: 'Extractor Error' },
        '1920': { decimal: 1920, description: 'Tray extract. fingers: wrong position', detail: 'OPTION Automatic full tray extraction. The fingers of the full tray extraction device are not positioned in the correct end stop position bottom stop or top stop. This message appears in diagnostics function to one of the end stop.', severity: 'error', action: 'Check extractor finger end stops.', category: 'Extractor Error' },
        '1924': { decimal: 1924, description: 'Function aborted', detail: 'Shelf position is below the reference point. Contact a service technician!', severity: 'error', action: 'Shelf position error. Contact service.', category: 'System Error' },
        '1925': { decimal: 1925, description: 'Height control HARDWARE ERROR', detail: 'The height detection system reports a hardware failure. Contact a service technician!', severity: 'critical', action: 'Height sensor hardware fault. Contact service.', category: 'Hardware Error' },
        '1926': { decimal: 1926, description: 'Height control is interrupted', detail: 'The height detection system reports that the measuring area is not vacant, possibly due to overhanging storage goods reaching into this area. Remove the stored goods!', severity: 'error', action: 'Clear obstruction from height detection area.', category: 'Height Error' },
        '1927': { decimal: 1927, description: 'Lift position ok err. Shelf sensor', detail: 'The lift is not positioned correctly. Contact a service technician!', severity: 'critical', action: 'Lift/shelf sensor error. Contact service.', category: 'Lift Error' },
        '1928': { decimal: 1928, description: 'Extractor fingers not at top', detail: 'The extractor fingers are mechanically misaligned. Contact a service technician!', severity: 'critical', action: 'Extractor finger misalignment. Contact service.', category: 'Extractor Error' },
        '1929': { decimal: 1929, description: 'Extractor fingers not at bottom', detail: 'The extractor fingers are mechanically misaligned. Contact a service technician!', severity: 'critical', action: 'Extractor finger misalignment. Contact service.', category: 'Extractor Error' },
        '1930': { decimal: 1930, description: 'Extractor fingers: wrong stop', detail: 'The extractor fingers are mechanically misaligned. Contact a service technician! IMPORTANT! Ensure that the extractor fingers are able to move freely without any obstruction and without jamming. If required, the lift needs to be positioned to a vacant area. Ensure that there are neither trays nor a closed shutter door in this area.', severity: 'critical', action: 'Check extractor fingers for obstructions. Contact service.', category: 'Extractor Error' },
        '1931': { decimal: 1931, description: 'Tray locking took too long', detail: 'OPTION Tray lock. It is impossible to lock or unlock the tray in a defined space of time. Contact a service technician!', severity: 'error', action: 'Tray lock mechanism timeout. Contact service.', category: 'Tray Lock Error' },
        '1932': { decimal: 1932, description: 'Shutter door jammed', detail: 'It is impossible to open or close the shutter door correctly. Contact a service technician!', severity: 'critical', action: 'Shutter door jam. Contact service.', category: 'Shutter Error' },
        '1933': { decimal: 1933, description: 'Height detector not calibrated', detail: 'A calibration of the height detection system is required. Contact a service technician!', severity: 'error', action: 'Height detector needs calibration. Contact service.', category: 'Calibration Error' },
        '1934': { decimal: 1934, description: 'Wrong table position: HARDWARE ERROR', detail: 'OPTION Manual tray extraction. The sensors are faulty. Contact a service technician!', severity: 'critical', action: 'Table position sensor fault. Contact service.', category: 'Hardware Error' },
        '1935': { decimal: 1935, description: 'Tray extractor not in time', detail: 'This message is generated by the time control of the Z1-axis. Contact a service technician!', severity: 'critical', action: 'Extractor timing error. Contact service.', category: 'Extractor Error' },
        '1936': { decimal: 1936, description: 'Tray is not locked', detail: 'OPTION Tray lock. It is impossible to unlock the tray due to mechanical jamming. Contact a service technician!', severity: 'error', action: 'Tray lock jammed. Contact service.', category: 'Tray Lock Error' },
        '1937': { decimal: 1937, description: 'Tray lock hardware error', detail: 'OPTION Tray lock. Contact a service technician!', severity: 'critical', action: 'Tray lock hardware failure. Contact service.', category: 'Hardware Error' },
        '1938': { decimal: 1938, description: 'Tray lock pressure control device', detail: 'This message is generated by the compressed air controller. The customer\'s air pressure supply is has fallen below the required value.', severity: 'error', action: 'Check air pressure supply.', category: 'Pneumatic Error' },
        '1939': { decimal: 1939, description: 'Shutter door is not ready', detail: 'Shutter door failure. Contact a service technician!', severity: 'critical', action: 'Shutter door system fault. Contact service.', category: 'Shutter Error' },
        '1940': { decimal: 1940, description: 'Shutter door hardware error', detail: 'Shutter door hardware failure. Contact a service technician!', severity: 'critical', action: 'Shutter door hardware fault. Contact service.', category: 'Hardware Error' },
        '1944': { decimal: 1944, description: 'General hardware error', detail: 'Contact a service technician!', severity: 'critical', action: 'General hardware failure. Contact service.', category: 'Hardware Error' },
        '1950': { decimal: 1950, description: 'Extractor contactor is active', detail: 'Safety warning generated by the extractor relay. Contact a service technician!', severity: 'error', action: 'Extractor relay safety warning. Contact service.', category: 'Safety System' },
        '1951': { decimal: 1951, description: 'Lift contactor is active', detail: 'Safety warning generated by the lift relay. Contact a service technician!', severity: 'error', action: 'Lift relay safety warning. Contact service.', category: 'Safety System' },
        '1952': { decimal: 1952, description: 'Access op. contactor is active', detail: 'Safety warning generated by a relay in an access opening. Contact a service technician!', severity: 'error', action: 'Access opening relay warning. Contact service.', category: 'Safety System' },
        '1953': { decimal: 1953, description: 'XY contactor is defective', detail: 'No relay feedback. Contact a service technician!', severity: 'critical', action: 'Relay feedback failure. Contact service.', category: 'Hardware Error' },
        '1954': { decimal: 1954, description: 'Extractor emergency stop', detail: 'The extractor is blocked. Contact a service technician!', severity: 'critical', action: 'Extractor blocked. Contact service.', category: 'Emergency' },
        '1955': { decimal: 1955, description: 'Fire alarm! Leave the room!', detail: 'OPTION Fire prevention alarm. This message is generated by the fire alarm system. A current process was aborted, the machine is no longer operable.', severity: 'critical', action: 'Evacuate immediately. Follow fire safety procedures.', category: 'Emergency' },
        '1956': { decimal: 1956, description: 'Kardex-MODUL GS216(A) not found', detail: 'Hardware failure. Contact a service technician!', severity: 'critical', action: 'Module GS216(A) not detected. Contact service.', category: 'Hardware Error' },
        '1961': { decimal: 1961, description: 'Weight measurement too long', detail: 'OPTION Weight management. A problem has occurred during the tray load measuring process. To repeat the tray storage process, press the ENTER key. Contact a service technician!', severity: 'error', action: 'Weight measurement timeout. Press ENTER to retry or contact service.', category: 'Weight Error' },
        '1962': { decimal: 1962, description: 'Extract.device:warn.light defective', detail: 'One of the warning lamps on the full tray extraction device is defective. For safety reasons it is no longer possible to operate the full tray extraction device. Contact a service technician!', severity: 'critical', action: 'Warning light failure. Contact service.', category: 'Safety System' },
        '1963': { decimal: 1963, description: 'Tray extractor emergency stop', detail: 'A sensor has not worked correctly during a tray storage or retrieval process. Contact a service technician!', severity: 'critical', action: 'Extractor sensor fault. Contact service.', category: 'Emergency' },
        '1964': { decimal: 1964, description: 'Tray extractor motor wrong direction', detail: 'OPTION Automatic full tray extraction. The rotational direction of the motor is not correct. A message appears during the learning procedure if the motor rotates in the wrong direction. During selflearn, the fingers travel on the upper end stop. Ensure that the access opening when looking for the reference sensor.', severity: 'critical', action: 'Motor rotation direction incorrect. Contact service for recalibration.', category: 'Extractor Error' },
        '1965': { decimal: 1965, description: 'Tray extraction: tray sensor faulty', detail: 'Defective tray sensor. Contact a service technician!', severity: 'critical', action: 'Tray sensor defective. Contact service.', category: 'Hardware Error' },
        '1966': { decimal: 1966, description: 'Tray extractor has no reference', detail: 'The current position does not correspond with the reference position. Activate service mode. Call up menu \"Position Z1-axis\". Resume readiness for operation. Press the F4-Taste to perform a reference run. Contact a service technician!', severity: 'error', action: 'Extractor reference lost. Perform reference run or contact service.', category: 'Extractor Error' },
        '1969': { decimal: 1969, description: 'Error from K2-conductor (break of the lift)', detail: 'Contact a service technician!', severity: 'critical', action: 'K2 conductor error. Contact service.', category: 'Hardware Error' },
        '1970': { decimal: 1970, description: 'Lift is at bottom hard-stop', detail: 'Positioning error of the lift drive system. Contact a service technician!', severity: 'critical', action: 'Lift at bottom hard stop. Contact service.', category: 'Lift Error' },
        '1971': { decimal: 1971, description: 'Lift is at top hard-stop', detail: 'Positioning error of the lift drive system. Contact a service technician!', severity: 'critical', action: 'Lift at top hard stop. Contact service.', category: 'Lift Error' },
        '1974': { decimal: 1974, description: 'Tray extr. reference sensor defective?', detail: 'The reference sensor is defective. Contact a service technician!', severity: 'critical', action: 'Reference sensor defective. Contact service.', category: 'Hardware Error' },
        '1975': { decimal: 1975, description: 'Tray extr. shutter door protection', detail: 'The tray recognition sensor recognises that the height detection light curtain was interrupted during the storage process, for example by overhanging storage goods.', severity: 'warning', action: 'Retrieve tray into access opening in service mode. Register the tray correctly. Store the tray. Contact service if needed.', category: 'Safety System' },
        '1976': { decimal: 1976, description: 'Unexpected tray on shelf', detail: 'An unknown tray is pushed on to a storage shelf, e.g. in service mode. Retrieve the tray into the access opening in service mode. Register the tray correctly. Store the tray. Contact a service technician!', severity: 'error', action: 'Unknown tray on shelf. Retrieve and register properly or contact service.', category: 'Tray Error' },
        '1977': { decimal: 1977, description: 'Extractor has no reference', detail: 'Activate service mode. Position the lift to the access opening and open the shutter door. Call up menu \"Diagnostics Z-axis\". Press the F5 key to perform a reference run. Contact a service technician!', severity: 'error', action: 'Extractor reference lost. Perform reference run or contact service.', category: 'Extractor Error' },
        '1978': { decimal: 1978, description: 'Vertical photo cell is interrupted', detail: 'OPTION Shaft control. The system reports that the shaft is not vacant, i.e. overhanging storage goods. Remedy: Disconnect the unit from mains power. Search for and remove the cause of the interruption of the photo cells.', severity: 'error', action: 'Clear shaft obstruction. Power cycle unit.', category: 'Safety System' },
        '1979': { decimal: 1979, description: 'Vertical photo cell defective', detail: 'OPTION Shaft control. One or several photo cells are defective. Remedy: Disconnect the unit from mains power. Replace the defective photo cell(s). Contact a service technician!', severity: 'critical', action: 'Photo cell defective. Power off and contact service.', category: 'Hardware Error' },
        '1981': { decimal: 1981, description: 'No external release signal', detail: 'OPTION Hardware Handshake. This message is always displayed prior to horizontal movement (extractor or automatic tray extraction) if the input with function No external release signal from the robot is not activated.', severity: 'warning', action: 'Check external handshake signal from robot/automation.', category: 'Interface Error' },
        '3007': { decimal: 3007, description: 'Local service mode', detail: 'Service works are being performed in a different access area. The machine is currently not fully operable.', severity: 'warning', action: 'Wait for service work to complete.', category: 'Service Mode' },
        '3008': { decimal: 3008, description: 'Remote Service mode', detail: 'Access to the unit via modem. The machine is currently not fully operable.', severity: 'warning', action: 'Remote service active. Wait for completion.', category: 'Service Mode' },
        '8019': { decimal: 8019, description: 'Wrong input', detail: 'Incorrect entry, please correct.', severity: 'warning', action: 'Correct the input entry.', category: 'Input Error' },
        '9001': { decimal: 9001, description: 'Function is not available', detail: 'The selected function is blocked (user administration), or the required licence is not available.', severity: 'warning', action: 'Check user permissions or license availability.', category: 'Authorization Error' },
        '1926': { decimal: 1926, description: 'Height detection system interrupted!', detail: 'The height detection system reports that the measuring area is not vacant, possibly storage goods reaching into this area. Remove the stored goods!', severity: 'error', action: 'Clear obstruction from height measurement area.', category: 'Height Error' },
        '7200': {
            decimal: 7200,
            description: 'Safety Device Error',
            detail: 'Safety device failure detected. The safety circuit or safety relay system has reported an error condition. This prevents machine operation for safety reasons.',
            severity: 'critical',
            action: 'Check all safety devices: emergency stop buttons, light curtains, safety relays, and door interlocks. Reset safety system after clearing the issue. Contact service technician if error persists.',
            category: 'Safety System'
        }
    },

    // Status Mapping
    status: {
        'RUNNING': {
            description: 'Machine Operating Normally',
            detail: 'The machine is functioning properly and processing operations.',
            severity: 'success',
            action: 'No action required. Monitor for any changes.',
            category: 'Operational'
        },
        'ERROR': {
            description: 'Machine Error State',
            detail: 'The machine has encountered an error condition that requires attention.',
            severity: 'error',
            action: 'Check machine HMI display for specific error details. Review recent operations and error logs.',
            category: 'Error'
        },
        'UNREACHABLE': {
            description: 'Network Connection Lost',
            detail: 'Cannot establish communication with the machine over the network.',
            severity: 'critical',
            action: 'Check network connectivity, power status, and Ethernet cables. Verify IP address configuration.',
            category: 'Network Error'
        },
        'UNKNOWN': {
            description: 'Status Unknown',
            detail: 'Unable to determine machine status. May be initializing or experiencing communication issues.',
            severity: 'warning',
            action: 'Wait for status to update. If persists, check network and machine power.',
            category: 'Unknown'
        }
    }
};

// Helper function to lookup error codes
function lookupErrorCode(code) {
    // Try to parse as hex or decimal
    let codeStr = String(code).toUpperCase().trim();
    
    // Normalize numeric codes (remove leading zeros: "0001" -> "1")
    let normalizedCode = codeStr;
    if (!isNaN(code)) {
        normalizedCode = String(parseInt(code));
    }
    
    // Check global CGI errors first (try both original and normalized)
    if (ERROR_CODE_DATABASE.cgi[codeStr]) {
        return ERROR_CODE_DATABASE.cgi[codeStr];
    }
    if (normalizedCode !== codeStr && ERROR_CODE_DATABASE.cgi[normalizedCode]) {
        return ERROR_CODE_DATABASE.cgi[normalizedCode];
    }
    
    // Check if it's a decimal number and search by decimal value
    if (!isNaN(code)) {
        const decimalCode = parseInt(code);
        // Check global errors by decimal value
        for (const [key, value] of Object.entries(ERROR_CODE_DATABASE.cgi)) {
            if (value.decimal === decimalCode) {
                return value;
            }
        }
    }
    
    // Check command-specific errors
    // Extract command number if in format 0x000XYYYY
    if (codeStr.startsWith('0X') && codeStr.length === 10) {
        const cmdNum = '0x000' + codeStr[5]; // Extract command digit
        const fullCode = codeStr;
        
        if (ERROR_CODE_DATABASE[cmdNum] && ERROR_CODE_DATABASE[cmdNum][fullCode]) {
            return ERROR_CODE_DATABASE[cmdNum][fullCode];
        }
    }
    
    // Check TCP/IP codes
    if (ERROR_CODE_DATABASE.tcp[codeStr]) {
        return ERROR_CODE_DATABASE.tcp[codeStr];
    }
    if (normalizedCode !== codeStr && ERROR_CODE_DATABASE.tcp[normalizedCode]) {
        return ERROR_CODE_DATABASE.tcp[normalizedCode];
    }
    
    // Check custom application codes (CONN, MACH, 0000, etc.)
    if (ERROR_CODE_DATABASE.custom[codeStr]) {
        return ERROR_CODE_DATABASE.custom[codeStr];
    }
    if (normalizedCode !== codeStr && ERROR_CODE_DATABASE.custom[normalizedCode]) {
        return ERROR_CODE_DATABASE.custom[normalizedCode];
    }
    
    // Check C2000 firmware errors (0-46) FIRST - Higher priority than modes
    // This ensures error code "0001" matches firmware error, not mode "1"
    if (ERROR_CODE_DATABASE.c2000_firmware_errors[codeStr]) {
        return ERROR_CODE_DATABASE.c2000_firmware_errors[codeStr];
    }
    if (normalizedCode !== codeStr && ERROR_CODE_DATABASE.c2000_firmware_errors[normalizedCode]) {
        return ERROR_CODE_DATABASE.c2000_firmware_errors[normalizedCode];
    }
    
    // Check C2000 operating modes (0, 1, 2, 3)
    if (ERROR_CODE_DATABASE.c2000_modes[codeStr]) {
        return ERROR_CODE_DATABASE.c2000_modes[codeStr];
    }
    if (normalizedCode !== codeStr && ERROR_CODE_DATABASE.c2000_modes[normalizedCode]) {
        return ERROR_CODE_DATABASE.c2000_modes[normalizedCode];
    }
    
    // Check C2000 status codes
    if (ERROR_CODE_DATABASE.c2000_status[codeStr]) {
        return ERROR_CODE_DATABASE.c2000_status[codeStr];
    }
    if (normalizedCode !== codeStr && ERROR_CODE_DATABASE.c2000_status[normalizedCode]) {
        return ERROR_CODE_DATABASE.c2000_status[normalizedCode];
    }
    
    // Check machine messages (2000-2999 range)
    if (ERROR_CODE_DATABASE.machine_messages[codeStr]) {
        return ERROR_CODE_DATABASE.machine_messages[codeStr];
    }
    if (normalizedCode !== codeStr && ERROR_CODE_DATABASE.machine_messages[normalizedCode]) {
        return ERROR_CODE_DATABASE.machine_messages[normalizedCode];
    }
    
    // Check status codes
    if (ERROR_CODE_DATABASE.status[codeStr]) {
        return ERROR_CODE_DATABASE.status[codeStr];
    }
    if (normalizedCode !== codeStr && ERROR_CODE_DATABASE.status[normalizedCode]) {
        return ERROR_CODE_DATABASE.status[normalizedCode];
    }
    
    return null;
}

// Get severity color
function getErrorSeverityColor(severity) {
    const colors = {
        'success': '#22c55e',
        'info': '#3b82f6',
        'warning': '#f59e0b',
        'error': '#ef4444',
        'critical': '#dc2626'
    };
    return colors[severity] || '#6b7280';
}

// Get severity icon
function getErrorSeverityIcon(severity) {
    const icons = {
        'success': 'fa-check-circle',
        'info': 'fa-info-circle',
        'warning': 'fa-exclamation-triangle',
        'error': 'fa-exclamation-circle',
        'critical': 'fa-times-circle'
    };
    return icons[severity] || 'fa-question-circle';
}

// Format error information for display
function formatErrorInfo(errorData, code) {
    if (!errorData) {
        return {
            title: `Error Code: ${code}`,
            description: 'Unknown error code',
            detail: 'This error code is not in the documentation database.',
            severity: 'warning',
            action: 'Refer to machine documentation or contact technical support.',
            category: 'Unknown',
            color: '#6b7280',
            icon: 'fa-question-circle'
        };
    }
    
    return {
        title: `${errorData.description} (${code})`,
        description: errorData.description,
        detail: errorData.detail,
        severity: errorData.severity,
        action: errorData.action,
        category: errorData.category,
        decimal: errorData.decimal,
        color: getErrorSeverityColor(errorData.severity),
        icon: getErrorSeverityIcon(errorData.severity)
    };
}

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        ERROR_CODE_DATABASE,
        lookupErrorCode,
        formatErrorInfo,
        getErrorSeverityColor,
        getErrorSeverityIcon
    };
}
